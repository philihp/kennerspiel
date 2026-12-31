defmodule Pds.ApiTest do
  use Pds.ApiCase
  alias Pds.{Car, Cbor, Cid, Mst, Repo}

  @game "com.kennerspiel.ora.game"
  @move "com.kennerspiel.ora.move"

  defp create(account, collection, record, extra \\ %{}) do
    post("/xrpc/com.atproto.repo.createRecord",
      headers: bearer(account.access),
      body: Map.merge(%{repo: account.did, collection: collection, record: record}, extra)
    )
  end

  describe "accounts and sessions" do
    test "the server tells what it is" do
      assert get("/xrpc/_health").status == 200
      server = get("/xrpc/com.atproto.server.describeServer").json
      assert server["did"] == "did:web:pds.test"
      assert server["availableUserDomains"] == [".pds.test"]
      assert get("/xrpc/com.example.none").status == 501
      assert get("/none").status == 404
      assert request("OPTIONS", "/xrpc/_health").headers["access-control-allow-origin"] == "*"
    end

    test "an invite code makes an account with an empty repository" do
      input = %{handle: "alice.pds.test", password: "long password", inviteCode: "invite-code"}
      created = post("/xrpc/com.atproto.server.createAccount", body: input)

      assert %{
               "did" => "did:web:alice.pds.test",
               "handle" => "alice.pds.test",
               "accessJwt" => access
             } = created.json

      assert get("/xrpc/com.atproto.server.getSession", headers: bearer(access)).json["did"] ==
               "did:web:alice.pds.test"

      assert get("/xrpc/com.atproto.sync.listRepos").json["repos"] |> length() == 1

      refused = fn change ->
        post("/xrpc/com.atproto.server.createAccount", body: Map.merge(input, change)).json["error"]
      end

      assert refused.(%{}) == "HandleNotAvailable"
      assert refused.(%{handle: "bob.pds.test", inviteCode: "wrong-code!"}) == "InvalidInviteCode"
      assert refused.(%{handle: "bob.other.test"}) == "InvalidHandle"
      assert refused.(%{handle: "Bob.pds.test"}) == "InvalidHandle"
      assert refused.(%{handle: "bob.pds.test", password: "short"}) == "InvalidPassword"
    end

    test "a did:plc account sends its first operation to the directory" do
      sent = self()

      post = fn url, body ->
        send(sent, {:plc, url, Pds.Json.decode(body)})
        {:ok, 200, ""}
      end

      context = context(%{config: %{config() | did_method: :plc}, post: post})

      assert {:ok, %{did: "did:plc:" <> id = did, key: key}} =
               Pds.Api.create_account("carol.pds.test", "long password", context)

      assert byte_size(id) == 24
      assert_received {:plc, url, {:ok, operation}}
      assert url == "https://plc.test/" <> did
      assert operation["verificationMethods"] == %{"atproto" => Pds.Keys.did_key(key)}
      assert operation["services"]["atproto_pds"]["endpoint"] == "https://pds.test"
      assert operation["alsoKnownAs"] == ["at://carol.pds.test"]

      failed = context(%{config: %{config() | did_method: :plc}})
      assert Pds.Api.create_account("dave.pds.test", "long password", failed) == {:error, :plc}
    end

    test "a session starts with the password, and a refresh replaces its token" do
      alice = account("alice")

      assert get("/xrpc/com.atproto.server.getSession", headers: bearer(alice.access)).json[
               "handle"
             ] == alice.handle

      wrong =
        post("/xrpc/com.atproto.server.createSession",
          body: %{identifier: alice.handle, password: "nope"}
        )

      assert {wrong.status, wrong.json["error"]} == {401, "AuthenticationRequired"}

      assert post("/xrpc/com.atproto.server.createSession",
               body: %{identifier: alice.did, password: "password-alice"}
             ).status == 200

      refreshed = post("/xrpc/com.atproto.server.refreshSession", headers: bearer(alice.refresh))
      assert refreshed.status == 200

      assert post("/xrpc/com.atproto.server.refreshSession", headers: bearer(alice.refresh)).json[
               "error"
             ] == "ExpiredToken"

      assert post("/xrpc/com.atproto.server.refreshSession", headers: bearer(alice.access)).status ==
               400

      assert post("/xrpc/com.atproto.server.deleteSession",
               headers: bearer(refreshed.json["refreshJwt"])
             ).status == 200

      assert post("/xrpc/com.atproto.server.refreshSession",
               headers: bearer(refreshed.json["refreshJwt"])
             ).status == 400
    end

    test "an access token stops after two hours" do
      alice = account("alice")
      wait(7300)
      expired = get("/xrpc/com.atproto.server.getSession", headers: bearer(alice.access))
      assert {expired.status, expired.json["error"]} == {400, "ExpiredToken"}
      assert get("/xrpc/com.atproto.server.getSession").json["error"] == "AuthMissing"

      assert get("/xrpc/com.atproto.server.getSession", headers: bearer("a.b.c")).json["error"] ==
               "InvalidToken"
    end
  end

  describe "identity" do
    test "the host name of a handle gives the DID and the DID document" do
      alice = account("alice")
      assert get("/.well-known/atproto-did", host: alice.handle).body == alice.did
      assert get("/.well-known/atproto-did", host: "none.pds.test").status == 404

      document = get("/.well-known/did.json", host: alice.handle).json
      assert document["id"] == alice.did
      assert document["alsoKnownAs"] == ["at://alice.pds.test"]

      assert [
               %{
                 "id" => "did:web:alice.pds.test#atproto",
                 "type" => "Multikey",
                 "publicKeyMultibase" => "zDn" <> _
               }
             ] = document["verificationMethod"]

      assert [%{"id" => "#atproto_pds", "serviceEndpoint" => "https://pds.test"}] =
               document["service"]

      assert get("/.well-known/did.json").json["id"] == "did:web:pds.test"
      assert get("/.well-known/did.json", host: "none.pds.test").status == 404

      assert get("/xrpc/com.atproto.identity.resolveHandle", query: [handle: "Alice.PDS.test"]).json ==
               %{"did" => alice.did}

      assert get("/xrpc/com.atproto.identity.resolveHandle", query: [handle: "bob.pds.test"]).json[
               "error"
             ] == "HandleNotFound"
    end
  end

  describe "records" do
    test "a record is written, read and listed" do
      alice = account("alice")

      created =
        create(alice, @game, %{command: "CONFIG 2 france long", createdAt: "2026-12-31T00:00:00Z"})

      assert %{
               "uri" => "at://did:web:alice.pds.test/" <> path,
               "cid" => cid,
               "commit" => %{"rev" => rev},
               "validationStatus" => "unknown"
             } = created.json

      [@game, rkey] = String.split(path, "/")
      assert Pds.Tid.valid?(rkey) and Pds.Tid.valid?(rev)

      read =
        get("/xrpc/com.atproto.repo.getRecord",
          query: [repo: alice.handle, collection: @game, rkey: rkey]
        )

      assert read.json["cid"] == cid

      assert read.json["value"] == %{
               "$type" => @game,
               "command" => "CONFIG 2 france long",
               "createdAt" => "2026-12-31T00:00:00Z"
             }

      assert get("/xrpc/com.atproto.repo.getRecord",
               query: [repo: alice.did, collection: @game, rkey: rkey, cid: cid]
             ).status == 200

      assert get("/xrpc/com.atproto.repo.getRecord",
               query: [repo: alice.did, collection: @game, rkey: "none"]
             ).json["error"] == "RecordNotFound"

      assert get("/xrpc/com.atproto.repo.getRecord",
               query: [repo: "did:web:none", collection: @game, rkey: rkey]
             ).json["error"] == "RepoNotFound"

      assert get("/xrpc/com.atproto.repo.getRecord", query: [repo: alice.did]).json["error"] ==
               "InvalidRequest"

      described = get("/xrpc/com.atproto.repo.describeRepo", query: [repo: alice.handle]).json
      assert described["collections"] == [@game]
      assert described["didDoc"]["id"] == alice.did
    end

    test "a reply holds strong references, and a list has pages" do
      alice = account("alice")
      root = create(alice, @game, %{command: "CONFIG 1 france short"}).json
      ref = Map.take(root, ["uri", "cid"])

      moves =
        Enum.map(1..5, fn n ->
          create(alice, @move, %{command: "MOVE #{n}", reply: %{root: ref, parent: ref}}).json
        end)

      list = fn query ->
        get("/xrpc/com.atproto.repo.listRecords",
          query: [repo: alice.did, collection: @move] ++ query
        ).json
      end

      commands = fn page -> Enum.map(page["records"], & &1["value"]["command"]) end

      first = list.(limit: 2)
      assert commands.(first) == ["MOVE 5", "MOVE 4"]
      second = list.(limit: 2, cursor: first["cursor"])
      assert commands.(second) == ["MOVE 3", "MOVE 2"]
      last = list.(limit: 2, cursor: second["cursor"])
      assert commands.(last) == ["MOVE 1"]
      refute Map.has_key?(last, "cursor")
      assert commands.(list.(reverse: true, limit: 3)) == ["MOVE 1", "MOVE 2", "MOVE 3"]
      assert hd(first["records"])["value"]["reply"]["parent"] == ref
      assert hd(first["records"])["cid"] == List.last(moves)["cid"]
      assert list.([]) |> commands.() |> length() == 5

      assert get("/xrpc/com.atproto.repo.listRecords", query: [repo: alice.did, collection: @game]).json[
               "records"
             ]
             |> length() == 1
    end

    test "put, delete and a batch of writes" do
      alice = account("alice")

      put = fn record ->
        post("/xrpc/com.atproto.repo.putRecord",
          headers: bearer(alice.access),
          body: %{repo: alice.did, collection: @game, rkey: "self", record: record}
        )
      end

      read = fn rkey ->
        get("/xrpc/com.atproto.repo.getRecord",
          query: [repo: alice.did, collection: @game, rkey: rkey]
        )
      end

      assert put.(%{command: "one"}).status == 200
      assert put.(%{command: "two"}).status == 200
      assert read.("self").json["value"]["command"] == "two"

      assert create(alice, @game, %{command: "x"}, %{rkey: "self"}).json["error"] ==
               "InvalidRequest"

      delete = fn ->
        post("/xrpc/com.atproto.repo.deleteRecord",
          headers: bearer(alice.access),
          body: %{repo: alice.did, collection: @game, rkey: "self"}
        )
      end

      assert %{"commit" => %{"cid" => _}} = delete.().json
      assert delete.().json == %{}
      assert read.("self").status == 400

      batch =
        post("/xrpc/com.atproto.repo.applyWrites",
          headers: bearer(alice.access),
          body: %{
            repo: alice.did,
            writes: [
              %{
                "$type" => "com.atproto.repo.applyWrites#create",
                collection: @game,
                rkey: "a",
                value: %{command: "a"}
              },
              %{
                "$type" => "com.atproto.repo.applyWrites#create",
                collection: @move,
                value: %{command: "b"}
              },
              %{
                "$type" => "com.atproto.repo.applyWrites#create",
                collection: @move,
                value: %{command: "c"}
              }
            ]
          }
        )

      assert [
               %{"uri" => "at://did:web:alice.pds.test/com.kennerspiel.ora.game/a"},
               %{"uri" => b},
               %{"uri" => c}
             ] = batch.json["results"]

      assert b != c

      change =
        post("/xrpc/com.atproto.repo.applyWrites",
          headers: bearer(alice.access),
          body: %{
            repo: alice.did,
            writes: [
              %{
                "$type" => "com.atproto.repo.applyWrites#update",
                collection: @game,
                rkey: "a",
                value: %{command: "a2"}
              },
              %{
                "$type" => "com.atproto.repo.applyWrites#delete",
                collection: @move,
                rkey: b |> String.split("/") |> List.last()
              }
            ]
          }
        )

      assert [
               %{"$type" => "com.atproto.repo.applyWrites#updateResult"},
               %{"$type" => "com.atproto.repo.applyWrites#deleteResult"}
             ] = change.json["results"]

      assert read.("a").json["value"]["command"] == "a2"

      # One bad write stops the full batch.
      bad =
        post("/xrpc/com.atproto.repo.applyWrites",
          headers: bearer(alice.access),
          body: %{
            repo: alice.did,
            writes: [
              %{
                "$type" => "com.atproto.repo.applyWrites#create",
                collection: @game,
                rkey: "b",
                value: %{command: "b"}
              },
              %{"$type" => "com.atproto.repo.applyWrites#delete", collection: @game, rkey: "none"}
            ]
          }
        )

      assert bad.status == 400
      assert read.("b").status == 400
    end

    test "a write needs the token of its repository and correct data" do
      alice = account("alice")
      bob = account("bob")
      body = %{repo: alice.did, collection: @game, record: %{command: "x"}}

      write = fn headers, change ->
        post("/xrpc/com.atproto.repo.createRecord", headers: headers, body: Map.merge(body, change))
      end

      assert write.(%{}, %{}).status == 401
      assert write.(bearer(bob.access), %{}).json["error"] == "Forbidden"
      assert write.(bearer(alice.refresh), %{}).status == 401
      assert write.(bearer(alice.access), %{collection: "nope"}).json["error"] == "InvalidRequest"
      assert write.(bearer(alice.access), %{rkey: "a/b"}).json["error"] == "InvalidRequest"

      assert write.(bearer(alice.access), %{record: %{"$type" => "com.other.thing"}}).json["error"] ==
               "InvalidRequest"

      assert write.(bearer(alice.access), %{record: %{number: 1.5}}).json["error"] ==
               "InvalidRequest"

      assert write.(bearer(alice.access), %{validate: true}).json["error"] == "InvalidRequest"

      assert write.(bearer(alice.access), %{
               swapCommit: "bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm"
             }).json["error"] == "InvalidSwap"

      head = get("/xrpc/com.atproto.sync.getLatestCommit", query: [did: alice.did]).json
      assert write.(bearer(alice.access), %{swapCommit: head["cid"]}).status == 200

      assert post("/xrpc/com.atproto.repo.createRecord",
               headers: bearer(alice.access),
               body: "not json",
               type: "application/json"
             ).status == 400
    end
  end

  describe "sync" do
    test "the export of a repository has a signed commit and all records" do
      alice = account("alice")
      Enum.each(1..30, &create(alice, @move, %{command: "MOVE #{&1}"}))

      exported = get("/xrpc/com.atproto.sync.getRepo", query: [did: alice.did])
      assert exported.headers["content-type"] == "application/vnd.ipld.car"
      assert {:ok, [root], blocks} = Car.decode(exported.body)
      blocks = Map.new(blocks)
      commit = Map.fetch!(blocks, root)
      assert Repo.verify_commit(commit, alice.key)

      assert %{"did" => did, "version" => 3, "data" => data, "rev" => rev, "prev" => nil} =
               Cbor.decode!(commit)

      assert did == alice.did
      assert data |> Mst.list(&Map.fetch!(blocks, &1)) |> length() == 30

      latest = get("/xrpc/com.atproto.sync.getLatestCommit", query: [did: alice.did]).json
      assert latest == %{"cid" => Cid.encode(root), "rev" => rev}

      assert get("/xrpc/com.atproto.sync.getRepoStatus", query: [did: alice.did]).json == %{
               "did" => alice.did,
               "active" => true,
               "rev" => rev
             }

      assert get("/xrpc/com.atproto.sync.getRepo", query: [did: "did:web:none"]).json["error"] ==
               "RepoNotFound"

      some = blocks |> Map.keys() |> Enum.take(3)

      got =
        get("/xrpc/com.atproto.sync.getBlocks",
          query: [{"did", alice.did} | Enum.map(some, &{"cids", Cid.encode(&1)})]
        )

      assert {:ok, _, list} = Car.decode(got.body)
      assert Enum.sort(Enum.map(list, &elem(&1, 0))) == Enum.sort(some)
    end

    test "the proof of one record is sufficient to read it" do
      alice = account("alice")
      Enum.each(1..40, &create(alice, @move, %{command: "MOVE #{&1}"}))
      record = create(alice, @game, %{command: "CONFIG"}, %{rkey: "one"}).json

      proof =
        get("/xrpc/com.atproto.sync.getRecord",
          query: [did: alice.did, collection: @game, rkey: "one"]
        )

      assert {:ok, [root], blocks} = Car.decode(proof.body)
      blocks = Map.new(blocks)
      assert map_size(blocks) < 12
      assert Repo.verify_commit(Map.fetch!(blocks, root), alice.key)
      %{"data" => data} = Cbor.decode!(Map.fetch!(blocks, root))
      cid = Mst.get(data, "#{@game}/one", &Map.fetch!(blocks, &1))
      assert Cid.encode(cid) == record["cid"]
      assert Cbor.decode!(Map.fetch!(blocks, cid))["command"] == "CONFIG"

      absent =
        get("/xrpc/com.atproto.sync.getRecord",
          query: [did: alice.did, collection: @game, rkey: "two"]
        )

      assert {:ok, [root], blocks} = Car.decode(absent.body)
      blocks = Map.new(blocks)
      %{"data" => data} = Cbor.decode!(Map.fetch!(blocks, root))
      assert Mst.get(data, "#{@game}/two", &Map.fetch!(blocks, &1)) == nil
    end
  end
end
