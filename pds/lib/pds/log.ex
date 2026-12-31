defmodule Pds.Log do
  @moduledoc """
  An append-only file of frames. Each frame has a length and a CRC before its payload.

  When the power goes off during a write, the last frame is not complete. `fold/3` finds the
  first bad frame and cuts the file there, thus all frames before it stay good.
  A log with no path keeps its frames in memory, for the tests.
  """
  defstruct [:path, :fd, size: 0, mem: %{}]

  @type place :: {offset :: non_neg_integer, size :: non_neg_integer}

  def open(nil), do: %__MODULE__{}

  def open(path) do
    File.mkdir_p!(Path.dirname(path))
    {:ok, fd} = :file.open(path, [:read, :append, :raw, :binary])
    %__MODULE__{path: path, fd: fd}
  end

  @doc "Reads all good frames in sequence: `fun.(payload, place, acc)`. Cuts a damaged end."
  def fold(%__MODULE__{fd: nil} = log, acc, _fun), do: {log, acc}

  def fold(%__MODULE__{path: path, fd: fd} = log, acc, fun) do
    {:ok, reader} = :file.open(path, [:read, :raw, :binary, {:read_ahead, 65_536}])
    {size, acc} = scan(reader, 0, acc, fun)
    :ok = :file.close(reader)

    if File.stat!(path).size != size do
      {:ok, _} = :file.position(fd, size)
      :ok = :file.truncate(fd)
    end

    {%{log | size: size}, acc}
  end

  defp scan(reader, offset, acc, fun) do
    with {:ok, <<size::32, crc::32>>} <- :file.read(reader, 8),
         {:ok, payload} when byte_size(payload) == size <- read_exact(reader, size),
         true <- :erlang.crc32(payload) == crc do
      scan(reader, offset + 8 + size, fun.(payload, {offset, size}, acc), fun)
    else
      _ -> {offset, acc}
    end
  end

  defp read_exact(_reader, 0), do: {:ok, ""}
  defp read_exact(reader, size), do: :file.read(reader, size)

  @doc "Appends payloads with one write. Returns the new log and the place of each payload."
  @spec append(%__MODULE__{}, [binary]) :: {%__MODULE__{}, [place]}
  def append(log, []), do: {log, []}

  def append(%__MODULE__{size: size} = log, payloads) do
    {places, size} = Enum.map_reduce(payloads, size, &{{&2, byte_size(&1)}, &2 + 8 + byte_size(&1)})
    {write(log, payloads, places) |> Map.put(:size, size), places}
  end

  defp write(%__MODULE__{fd: nil, mem: mem} = log, payloads, places),
    do: %{
      log
      | mem: places |> Enum.map(&elem(&1, 0)) |> Enum.zip(payloads) |> Map.new() |> Map.merge(mem)
    }

  defp write(%__MODULE__{fd: fd} = log, payloads, _places) do
    frames = Enum.map(payloads, &[<<byte_size(&1)::32, :erlang.crc32(&1)::32>>, &1])
    :ok = :file.write(fd, frames)
    # Some file systems have no sync. The write is then as safe as the file system permits.
    _ = :file.datasync(fd)
    log
  end

  @spec read(%__MODULE__{}, place) :: binary
  def read(%__MODULE__{fd: nil, mem: mem}, {offset, _size}), do: Map.fetch!(mem, offset)

  def read(%__MODULE__{}, {_offset, 0}), do: ""

  def read(%__MODULE__{fd: fd}, {offset, size}) do
    {:ok, payload} = :file.pread(fd, offset + 8, size)
    payload
  end
end
