defmodule Pds.InteropTest do
  @moduledoc """
  Gives repositories of this code to the reference TypeScript libraries.

      cd interop && npm install && cd .. && mix test --include interop
  """
  use ExUnit.Case, async: true
  alias Pds.{Car, Json, Keys, Repo, Tid}

  @collection "com.kennerspiel.ora.move"

  defp record(n),
    do: %{"$type" => @collection, "command" => "MOVE #{n}", "createdAt" => "2026-12-31T00:00:00Z"}

  defp rkey(n), do: Tid.encode(1_798_000_000_000_000 + n)

  defp lines(head, load),
    do: head.data |> Pds.Mst.list(load) |> Enum.map(fn {path, cid} -> "#{path} #{cid}" end)

  defp repository(curve) do
    key = Keys.generate(curve)
    did = "did:example:#{curve}"

    context = fn rev, blocks ->
      %{did: did, key: key, rev: Tid.encode(rev), load: &Map.fetch!(blocks, &1)}
    end

    {:ok, one} =
      Repo.apply_writes(
        nil,
        Enum.map(1..120, &{:create, @collection, rkey(&1), record(&1)}),
        context.(1, %{})
      )

    writes =
      Enum.map(121..140, &{:create, @collection, rkey(&1), record(&1)}) ++
        Enum.map([3, 60, 119], &{:update, @collection, rkey(&1), record(-&1)}) ++
        Enum.map([1, 2, 59, 61, 120], &{:delete, @collection, rkey(&1)}) ++
        [
          {:create, "com.kennerspiel.ora.game", rkey(0),
           %{"$type" => "com.kennerspiel.ora.game", "command" => "CONFIG 2 france long"}}
        ]

    {:ok, two} = Repo.apply_writes(one.head, writes, context.(2, one.blocks))
    all = Map.merge(one.blocks, two.blocks)
    {key, did, one, two, all}
  end

  @tag :interop
  test "the reference libraries accept our repositories, signatures and event proofs" do
    dir = Path.join(System.tmp_dir!(), "pds-interop-#{System.unique_integer([:positive])}")
    File.mkdir_p!(dir)

    cases =
      for curve <- [:p256, :k256] do
        {key, did, one, two, all} = repository(curve)
        name = Atom.to_string(curve)

        File.write!(
          Path.join(dir, "#{name}-1.car"),
          Car.encode(one.head.commit, Repo.export(one.head, &Map.fetch!(one.blocks, &1)))
        )

        File.write!(
          Path.join(dir, "#{name}-2.car"),
          Car.encode(two.head.commit, Repo.export(two.head, &Map.fetch!(all, &1)))
        )

        File.write!(
          Path.join(dir, "#{name}-event.car"),
          Car.encode(two.head.commit, Map.merge(two.blocks, two.proof))
        )

        %{
          name: name,
          curve: name,
          did: did,
          didKey: Keys.did_key(key),
          privateKey: Base.encode16(key.priv, case: :lower),
          first: lines(one.head, &Map.fetch!(one.blocks, &1)),
          second: lines(two.head, &Map.fetch!(all, &1)),
          ops:
            Enum.map(
              two.ops,
              &%{action: &1.action, path: &1.path, prev: &1.prev && to_string(&1.prev)}
            ),
          prevData: to_string(two.prev_data)
        }
      end

    File.write!(Path.join(dir, "cases.json"), Json.encode(cases))
    {output, status} = System.cmd("node", ["interop/check.mjs", dir], stderr_to_stdout: true)
    assert status == 0, output
    assert output =~ "p256: ok (136 records)"
    assert output =~ "k256: ok (136 records)"
  end
end
