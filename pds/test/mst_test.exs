defmodule Pds.MstTest do
  use ExUnit.Case, async: true
  alias Pds.{Cid, Mst, ReferenceTree}

  @value Cid.decode!("bafyreie5cvv4h45feadgeuwhbcutmh6t2ceseocckahdoe6uat64zmz454")
  defp none(_cid), do: raise("no block must be read")
  defp root(tree), do: tree |> Mst.persist() |> elem(0) |> to_string()

  defp put_all(keys, tree \\ Mst.empty()),
    do: Enum.reduce(keys, tree, &Mst.put(&2, &1, @value, fn c -> none(c) end))

  test "the layer of a key is the same as in the reference vectors" do
    assert Mst.layer("2653ae71") == 0
    assert Mst.layer("blue") == 1
    assert Mst.layer("app.bsky.feed.post/454397e440ec") == 4
    assert Mst.layer("app.bsky.feed.post/9adeb165882c") == 8
  end

  test "the root hashes are the same as in the reference vectors" do
    assert root(Mst.empty()) == "bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm"

    assert root(put_all(["com.example.record/3jqfcqzm3fo2j"])) ==
             "bafyreibj4lsc3aqnrvphp5xmrnfoorvru4wynt6lwidqbm2623a6tatzdu"

    assert root(put_all(["com.example.record/3jqfcqzm3fx2j"])) ==
             "bafyreih7wfei65pxzhauoibu3ls7jgmkju4bspy4t2ha2qdjnzqvoy33ai"

    simple =
      Enum.map(
        ~w(3jqfcqzm3fp2j 3jqfcqzm3fr2j 3jqfcqzm3fs2j 3jqfcqzm3ft2j 3jqfcqzm4fc2j),
        &("com.example.record/" <> &1)
      )

    assert root(put_all(simple)) == "bafyreicmahysq4n6wfuxo522m6dpiy7z7qzym3dzs756t5n7nfdgccwq7m"
  end

  # Keys with a spread of layers, from a fixed generator.
  defp keys(count, seed) do
    1..count
    |> Enum.map(
      &("com.example.thing/" <> Base.encode16(:crypto.hash(:md5, <<seed, &1::32>>), case: :lower))
    )
    |> Enum.uniq()
  end

  defp shuffle(list, seed), do: Enum.sort_by(list, &:crypto.hash(:md5, <<seed>> <> &1))

  test "the sequence of the writes does not change the tree" do
    keys = keys(400, 1)
    expected = keys |> Enum.map(&{&1, @value}) |> ReferenceTree.build() |> root()
    assert Enum.max(Enum.map(keys, &Mst.layer/1)) >= 3

    for seed <- 1..4 do
      assert keys |> shuffle(seed) |> put_all() |> root() == expected
    end
  end

  test "a delete gives the tree of the keys that stay" do
    keys = keys(300, 2)

    for seed <- 1..4 do
      {gone, stay} = keys |> shuffle(seed) |> Enum.split(150)

      tree =
        Enum.reduce(gone, put_all(keys), fn key, tree ->
          tree |> Mst.delete(key, &none/1) |> elem(1)
        end)

      assert root(tree) == stay |> Enum.map(&{&1, @value}) |> ReferenceTree.build() |> root()
    end

    assert root(
             Enum.reduce(keys, put_all(keys), fn key, tree ->
               tree |> Mst.delete(key, &none/1) |> elem(1)
             end)
           ) == root(Mst.empty())

    assert Mst.delete(put_all(keys), "com.example.thing/none", &none/1) == :error
  end

  test "writes on a tree that is read from blocks give the same tree" do
    keys = keys(300, 3)
    {first, second} = Enum.split(keys, 200)
    {cid, blocks} = first |> put_all() |> Mst.persist()
    load = &Map.fetch!(blocks, &1)

    grown = Enum.reduce(second, cid, &Mst.put(&2, &1, @value, load))
    assert root(grown) == root(put_all(keys))

    {gone, stay} = Enum.split(first, 100)
    cut = Enum.reduce(gone, cid, fn key, tree -> tree |> Mst.delete(key, load) |> elem(1) end)
    assert root(cut) == root(put_all(stay))
  end

  test "get and list read the keys, and a prefix limits the blocks that are read" do
    other = Cid.of(:dag_cbor, "other")
    keys = keys(200, 4)

    tree =
      keys
      |> put_all()
      |> Mst.put("app.game/aaa", other, &none/1)
      |> Mst.put("app.game/bbb", other, &none/1)

    {cid, blocks} = Mst.persist(tree)
    load = &Map.fetch!(blocks, &1)

    assert Mst.get(cid, "app.game/aaa", load) == other
    assert Mst.get(cid, hd(keys), load) == @value
    assert Mst.get(cid, "app.game/none", load) == nil

    assert Mst.list(cid, load) |> Enum.map(&elem(&1, 0)) ==
             Enum.sort(["app.game/aaa", "app.game/bbb" | keys])

    {:ok, reads} = Agent.start_link(fn -> 0 end)
    counted = fn c -> Agent.update(reads, &(&1 + 1)) && load.(c) end
    assert Mst.list(cid, counted, "app.game/") == [{"app.game/aaa", other}, {"app.game/bbb", other}]
    assert Agent.get(reads, & &1) < div(map_size(blocks), 4)
  end

  test "a proof holds the path to a key and to the keys on each side" do
    keys = keys(300, 5)
    {cid, blocks} = keys |> put_all() |> Mst.persist()
    load = &Map.fetch!(blocks, &1)
    sorted = Enum.sort(keys)

    for index <- [0, 1, 77, 150, 298, 299] do
      key = Enum.at(sorted, index)
      proof = Mst.proof(cid, key, load)
      only = &Map.fetch!(proof, &1)
      assert Mst.get(cid, key, only) == @value
      # The proof is sufficient to remove the key and to make the hash of the tree without it.
      {:ok, without} = Mst.delete(cid, key, only)
      assert root(without) == root(put_all(List.delete(keys, key)))
      assert map_size(proof) < 20
    end

    absent = Mst.proof(cid, "com.example.thing/zzzz", load)
    assert Mst.get(cid, "com.example.thing/zzzz", &Map.fetch!(absent, &1)) == nil
  end
end
