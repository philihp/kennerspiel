defmodule Pds.ReferenceTree do
  @moduledoc """
  A second way to make a Merkle Search Tree, for the tests: from the full sorted list of keys.
  It shares no code with the write functions of `Pds.Mst`.
  """
  alias Pds.Mst

  @spec build([{binary, Pds.Cid.t()}]) :: Mst.tree()
  def build([]), do: Mst.empty()

  def build(pairs) do
    pairs = Enum.sort(pairs)
    top = pairs |> Enum.map(fn {key, _} -> Mst.layer(key) end) |> Enum.max()
    node(pairs, top)
  end

  defp node([], _layer), do: nil

  defp node(pairs, layer) do
    {first, groups} =
      pairs
      |> Enum.chunk_while(
        {nil, []},
        fn {key, _} = pair, {lead, below} ->
          if Mst.layer(key) == layer,
            do: {:cont, {lead, Enum.reverse(below)}, {pair, []}},
            else: {:cont, {lead, [pair | below]}}
        end,
        fn {lead, below} -> {:cont, {lead, Enum.reverse(below)}, nil} end
      )
      |> List.pop_at(0)

    {nil, before} = first

    %{
      l: node(before, layer - 1),
      e: Enum.map(groups, fn {{key, value}, below} -> {key, value, node(below, layer - 1)} end)
    }
  end
end
