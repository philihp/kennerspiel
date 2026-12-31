defmodule Pds.Repo do
  @moduledoc """
  A repository: the records of one account below one signed commit.

  `apply_writes/3` is pure. It reads blocks with `load` and returns the new blocks, thus the
  caller decides where the blocks go.
  """
  alias Pds.{Cbor, Cid, Keys, Mst}

  @type head :: %{commit: Cid.t(), data: Cid.t(), rev: String.t()}
  @type write ::
          {:create, collection :: String.t(), rkey :: String.t(), record :: map}
          | {:update, String.t(), String.t(), map}
          | {:delete, String.t(), String.t()}

  @type result :: %{
          head: head,
          since: String.t() | nil,
          prev_data: Cid.t() | nil,
          blocks: %{Cid.t() => binary},
          proof: %{Cid.t() => binary},
          ops: [%{action: atom, path: String.t(), cid: Cid.t() | nil, prev: Cid.t() | nil}]
        }

  @doc """
  Applies writes to a repository and signs the new commit.

  `head` is `nil` for a new repository. `context` has `:did`, `:key`, `:rev` and `:load`.
  Errors: `{:exists, path}`, `{:missing, path}`.
  """
  @spec apply_writes(head | nil, [write], map) :: {:ok, result} | {:error, term}
  def apply_writes(head, writes, %{did: did, key: key, rev: rev, load: load}) do
    data = head && head.data

    with {:ok, tree, ops, records} <- reduce(writes, data, load) do
      {root, nodes} = Mst.persist(tree)
      unsigned = %{"did" => did, "version" => 3, "data" => root, "rev" => rev, "prev" => nil}
      signature = Keys.sign(key, Cbor.encode(unsigned))
      commit = Cbor.encode(Map.put(unsigned, "sig", {:bytes, signature}))
      commit_cid = Cid.of(:dag_cbor, commit)
      blocks = nodes |> Map.merge(records) |> Map.put(commit_cid, commit)
      read = fn cid -> Map.get_lazy(blocks, cid, fn -> load.(cid) end) end

      proof =
        ops
        |> Enum.map(&Mst.proof(root, &1.path, read))
        |> Enum.reduce(%{commit_cid => commit}, &Map.merge/2)

      {:ok,
       %{
         head: %{commit: commit_cid, data: root, rev: rev},
         since: head && head.rev,
         prev_data: data,
         blocks: blocks,
         proof: proof,
         ops: ops
       }}
    end
  end

  defp reduce(writes, data, load) do
    writes
    |> Enum.reduce_while({:ok, data || Mst.empty(), [], %{}}, fn write, {:ok, tree, ops, blocks} ->
      case step(write, tree, load) do
        {:ok, tree, op, block} -> {:cont, {:ok, tree, [op | ops], Map.merge(blocks, block)}}
        error -> {:halt, error}
      end
    end)
    |> case do
      {:ok, tree, ops, blocks} -> {:ok, tree, Enum.reverse(ops), blocks}
      error -> error
    end
  end

  defp step({action, collection, rkey, record}, tree, load) when action in [:create, :update] do
    path = collection <> "/" <> rkey
    bytes = Cbor.encode(record)
    cid = Cid.of(:dag_cbor, bytes)

    case {action, Mst.get(tree, path, load)} do
      {:create, nil} ->
        {:ok, Mst.put(tree, path, cid, load), op(:create, path, cid, nil), %{cid => bytes}}

      {:create, _} ->
        {:error, {:exists, path}}

      {:update, nil} ->
        {:error, {:missing, path}}

      {:update, prev} ->
        {:ok, Mst.put(tree, path, cid, load), op(:update, path, cid, prev), %{cid => bytes}}
    end
  end

  defp step({:delete, collection, rkey}, tree, load) do
    path = collection <> "/" <> rkey

    with prev when prev != nil <- Mst.get(tree, path, load),
         {:ok, tree} <- Mst.delete(tree, path, load) do
      {:ok, tree, op(:delete, path, nil, prev), %{}}
    else
      _ -> {:error, {:missing, path}}
    end
  end

  defp op(action, path, cid, prev), do: %{action: action, path: path, cid: cid, prev: prev}

  @doc "Checks the signature of a commit block against a public key."
  @spec verify_commit(binary, %{curve: Keys.curve(), pub: binary}) :: boolean
  def verify_commit(bytes, %{curve: curve, pub: pub}) do
    {%{"sig" => {:bytes, signature}}, unsigned} = bytes |> Cbor.decode!() |> Map.split(["sig"])
    Keys.verify(curve, pub, Cbor.encode(unsigned), signature)
  end

  @doc "All blocks of a repository, the commit first, for `com.atproto.sync.getRepo`."
  @spec export(head, Mst.load()) :: [{Cid.t(), binary}]
  def export(%{commit: commit, data: data}, load) do
    nodes = Mst.nodes(data, load)
    records = data |> Mst.list(load) |> Enum.map(fn {_, cid} -> {cid, load.(cid)} end)
    [{commit, load.(commit)} | nodes ++ records]
  end
end
