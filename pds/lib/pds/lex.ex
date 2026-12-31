defmodule Pds.Lex do
  @moduledoc """
  The two forms of atproto data: JSON for the HTTP routes and DAG-CBOR for the repository.

  In JSON a link is `{"$link": "<cid>"}` and bytes are `{"$bytes": "<base64>"}`.
  """
  alias Pds.Cid

  @doc "JSON data to the data model of `Pds.Cbor`. Returns `:error` for a float or a bad link."
  @spec from_json(term) :: {:ok, Pds.Cbor.value()} | :error
  def from_json(value) do
    {:ok, to_ipld(value)}
  catch
    :bad_lex -> :error
  end

  defp to_ipld(%{"$link" => text} = map) when map_size(map) == 1 do
    case Cid.decode(text) do
      {:ok, cid} -> cid
      :error -> throw(:bad_lex)
    end
  end

  defp to_ipld(%{"$bytes" => text} = map) when map_size(map) == 1 do
    case Base.decode64(text, padding: false) do
      {:ok, bytes} -> {:bytes, bytes}
      :error -> throw(:bad_lex)
    end
  end

  defp to_ipld(map) when is_map(map), do: Map.new(map, fn {k, v} -> {k, to_ipld(v)} end)
  defp to_ipld(list) when is_list(list), do: Enum.map(list, &to_ipld/1)
  defp to_ipld(value) when is_float(value), do: throw(:bad_lex)
  defp to_ipld(value) when is_binary(value) or is_integer(value) or is_boolean(value), do: value
  defp to_ipld(nil), do: nil

  @doc "The data model of `Pds.Cbor` to JSON data."
  @spec to_json(Pds.Cbor.value()) :: term
  def to_json(%Cid{} = cid), do: %{"$link" => Cid.encode(cid)}
  def to_json({:bytes, bytes}), do: %{"$bytes" => Base.encode64(bytes, padding: false)}
  def to_json(map) when is_map(map), do: Map.new(map, fn {k, v} -> {k, to_json(v)} end)
  def to_json(list) when is_list(list), do: Enum.map(list, &to_json/1)
  def to_json(value), do: value
end
