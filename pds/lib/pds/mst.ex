defmodule Pds.Mst do
  @moduledoc """
  The Merkle Search Tree of a repository: a sorted map from record path to record CID.

  The set of keys gives the shape of the tree, thus two repositories with equal records have
  equal root hashes. The layer of a key is the number of leading zero bit pairs of its SHA-256.

  A node in memory is `%{l: sub, e: [{key, value, sub}]}`. `l` is the subtree before the first
  key, and each entry holds the subtree after its key. A `sub` is `nil`, a `%Pds.Cid{}` (a node
  that is not read yet) or a node. All functions are pure: `load` is a function that gives the
  bytes of a block, and `persist/1` returns the blocks to write.
  """
  alias Pds.{Cbor, Cid}

  @type sub :: nil | Cid.t() | tree
  @type tree :: %{l: sub, e: [{binary, Cid.t(), sub}]}
  @type load :: (Cid.t() -> binary)

  @empty %{l: nil, e: []}

  @spec empty() :: tree
  def empty, do: @empty

  @spec layer(binary) :: non_neg_integer
  def layer(key), do: :sha256 |> :crypto.hash(key) |> zero_pairs(0)

  defp zero_pairs(<<0::2, rest::bitstring>>, n), do: zero_pairs(rest, n + 1)
  defp zero_pairs(_, n), do: n

  # ---- read -------------------------------------------------------------------------------

  @spec get(sub, binary, load) :: Cid.t() | nil
  def get(nil, _key, _load), do: nil

  def get(sub, key, load) do
    node = force(sub, load)

    case cut(node, key) do
      {_, [{^key, value, _} | _]} -> value
      {before, _} -> node |> gap(before) |> get(key, load)
    end
  end

  @doc "All `{key, value}` pairs in key sequence. `prefix` limits the result and the blocks read."
  @spec list(sub, load, binary) :: [{binary, Cid.t()}]
  def list(sub, load, prefix \\ ""), do: sub |> walk(load, prefix, nil, nil) |> Enum.reverse()

  defp walk(nil, _load, _prefix, _lo, _hi), do: []

  defp walk(sub, load, prefix, lo, hi) do
    if outside?(prefix, lo, hi) do
      []
    else
      %{l: l, e: entries} = force(sub, load)
      keys = Enum.map(entries, &elem(&1, 0))
      his = keys ++ [hi]

      first = walk(l, load, prefix, lo, hd(his))

      entries
      |> Enum.zip(tl(his))
      |> Enum.reduce(first, fn {{key, value, right}, next}, acc ->
        own = if String.starts_with?(key, prefix), do: [{key, value}], else: []
        walk(right, load, prefix, key, next) ++ own ++ acc
      end)
    end
  end

  # No key between `lo` and `hi` can start with `prefix`.
  defp outside?(prefix, lo, hi),
    do:
      (hi != nil and hi < prefix) or
        (lo != nil and lo > prefix and not String.starts_with?(lo, prefix))

  # ---- write ------------------------------------------------------------------------------

  @doc "Adds a key or replaces its value."
  @spec put(sub, binary, Cid.t(), load) :: tree
  def put(root, key, value, load) do
    node = force(root, load)
    height = height(node, load)
    layer = layer(key)

    cond do
      node == @empty ->
        %{l: nil, e: [{key, value, nil}]}

      layer > height ->
        {left, right} = split(node, key, load)
        wraps = layer - height - 1
        %{l: wrap(left, wraps), e: [{key, value, wrap(right, wraps)}]}

      true ->
        put_at(node, height, key, value, layer, load)
    end
  end

  defp put_at(node, height, key, value, layer, load) do
    {before, rest} = cut(node, key)
    child = gap(node, before)

    case {rest, height == layer} do
      {[{^key, _, right} | rest], _} ->
        set_gap(node, before, [{key, value, right} | rest], child)

      {_, true} ->
        {left, right} = split(child, key, load)
        set_gap(node, before, [{key, value, right} | rest], left)

      {_, false} when child == nil ->
        leaf = %{l: nil, e: [{key, value, nil}]}
        set_gap(node, before, rest, wrap(leaf, height - 1 - layer))

      {_, false} ->
        lower = child |> force(load) |> put_at(height - 1, key, value, layer, load)
        set_gap(node, before, rest, lower)
    end
  end

  @doc "Removes a key. Returns `:error` when the key is not in the tree."
  @spec delete(sub, binary, load) :: {:ok, tree} | :error
  def delete(root, key, load) do
    {:ok, root |> force(load) |> remove(key, load) |> trim(load)}
  catch
    :no_key -> :error
  end

  defp remove(node, key, load) do
    {before, rest} = cut(node, key)
    child = gap(node, before)

    case rest do
      [{^key, _, right} | rest] -> set_gap(node, before, rest, merge(child, right, load))
      _ when child == nil -> throw(:no_key)
      _ -> set_gap(node, before, rest, child |> force(load) |> remove(key, load) |> prune())
    end
  end

  # The root cannot be a node with one subtree and no key.
  defp trim(%{l: l, e: []}, load) when l != nil, do: l |> force(load) |> trim(load)
  defp trim(node, _load), do: node

  # ---- structure --------------------------------------------------------------------------

  defp force(nil, _load), do: @empty
  defp force(%Cid{} = cid, load), do: cid |> load.() |> decode_node()
  defp force(node, _load), do: node

  defp height(%{e: [{key, _, _} | _]}, _load), do: layer(key)
  defp height(%{l: nil}, _load), do: 0
  defp height(%{l: l}, load), do: 1 + (l |> force(load) |> height(load))

  # Entries with a key before `key`, and the others.
  defp cut(%{e: entries}, key), do: Enum.split_while(entries, &(elem(&1, 0) < key))

  # The subtree where `key` goes: after the last entry of `before`.
  defp gap(node, []), do: node.l
  defp gap(_node, before), do: before |> List.last() |> elem(2)

  defp set_gap(_node, [], rest, sub), do: %{l: sub, e: rest}

  defp set_gap(node, before, rest, sub) do
    {init, [{key, value, _}]} = Enum.split(before, -1)
    %{l: node.l, e: init ++ [{key, value, sub} | rest]}
  end

  defp prune(@empty), do: nil
  defp prune(node), do: node

  # Puts `sub` below `n` nodes that have no key, one for each layer that has no key.
  defp wrap(nil, _n), do: nil
  defp wrap(sub, 0), do: sub
  defp wrap(sub, n), do: wrap(%{l: sub, e: []}, n - 1)

  # Splits a subtree into the keys before `key` and the keys after it.
  defp split(nil, _key, _load), do: {nil, nil}

  defp split(sub, key, load) do
    node = force(sub, load)
    {before, rest} = cut(node, key)
    {left, right} = node |> gap(before) |> split(key, load)
    {node |> set_gap(before, [], left) |> prune(), prune(%{l: right, e: rest})}
  end

  # Joins two subtrees of the same layer. All keys of `a` are before all keys of `b`.
  defp merge(nil, b, _load), do: b
  defp merge(a, nil, _load), do: a

  defp merge(a, b, load) do
    {a, b} = {force(a, load), force(b, load)}
    set_gap(a, a.e, b.e, a |> gap(a.e) |> merge(b.l, load))
  end

  # ---- blocks -----------------------------------------------------------------------------

  @doc "Encodes all nodes in memory. Returns the root CID and the blocks."
  @spec persist(tree) :: {Cid.t(), %{Cid.t() => binary}}
  def persist(%{l: l, e: entries}) do
    {l, blocks} = persist_sub(l, %{})

    {entries, blocks} =
      Enum.map_reduce(entries, blocks, fn {key, value, right}, acc ->
        {right, acc} = persist_sub(right, acc)
        {{key, value, right}, acc}
      end)

    bytes = encode_node(%{l: l, e: entries})
    cid = Cid.of(:dag_cbor, bytes)
    {cid, Map.put(blocks, cid, bytes)}
  end

  defp persist_sub(sub, blocks) when is_nil(sub) or is_struct(sub, Cid), do: {sub, blocks}

  defp persist_sub(node, blocks) do
    {cid, more} = persist(node)
    {cid, Map.merge(blocks, more)}
  end

  @doc """
  The blocks that show the value of `key`, or that `key` is not in the tree, and also the
  keys on each side of it. A reader can use them to undo the last write of `key`.
  """
  @spec proof(Cid.t(), binary, load) :: %{Cid.t() => binary}
  def proof(root, key, load), do: path(root, key, load, %{})

  defp path(nil, _key, _load, acc), do: acc

  defp path(%Cid{} = cid, key, load, acc) do
    bytes = load.(cid)
    node = decode_node(bytes)
    acc = Map.put(acc, cid, bytes)
    {before, rest} = cut(node, key)
    child = gap(node, before)

    case rest do
      [{^key, _, right} | _] -> acc |> edge(child, load, :last) |> edge(right, load, :first)
      _ -> path(child, key, load, acc)
    end
  end

  # The nodes down one side of a subtree: to its last key or to its first key.
  defp edge(acc, nil, _load, _side), do: acc

  defp edge(acc, cid, load, side) do
    bytes = load.(cid)
    node = decode_node(bytes)
    next = if side == :first, do: node.l, else: gap(node, node.e)
    acc |> Map.put(cid, bytes) |> edge(next, load, side)
  end

  @doc "All node blocks of a tree, for a full export."
  @spec nodes(Cid.t(), load) :: [{Cid.t(), binary}]
  def nodes(cid, load) do
    bytes = load.(cid)
    %{l: l, e: entries} = decode_node(bytes)

    [l | Enum.map(entries, &elem(&1, 2))]
    |> Enum.reject(&is_nil/1)
    |> Enum.flat_map(&nodes(&1, load))
    |> then(&[{cid, bytes} | &1])
  end

  @spec decode_node(binary) :: tree
  def decode_node(bytes) do
    %{"l" => l, "e" => entries} = Cbor.decode!(bytes)

    entries
    |> Enum.map_reduce("", fn %{"p" => p, "k" => {:bytes, k}, "v" => v, "t" => t}, previous ->
      key = binary_part(previous, 0, p) <> k
      {{key, v, t}, key}
    end)
    |> then(fn {entries, _} -> %{l: l, e: entries} end)
  end

  @spec encode_node(%{l: Cid.t() | nil, e: [{binary, Cid.t(), Cid.t() | nil}]}) :: binary
  def encode_node(%{l: l, e: entries}) do
    entries
    |> Enum.map_reduce("", fn {key, value, right}, previous ->
      p = :binary.longest_common_prefix([previous, key])
      k = binary_part(key, p, byte_size(key) - p)
      {%{"p" => p, "k" => {:bytes, k}, "v" => value, "t" => right}, key}
    end)
    |> then(fn {entries, _} -> Cbor.encode(%{"l" => l, "e" => entries}) end)
  end
end
