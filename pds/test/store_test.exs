defmodule Pds.StoreTest do
  use ExUnit.Case
  alias Pds.{Accounts, Car, Cbor, Cid, Keys, Log, Mst, Records, Repo, Store}

  @move "com.kennerspiel.ora.move"
  @start 1_798_675_200_000_000

  defp tmp do
    dir = Path.join(System.tmp_dir!(), "pds-store-#{System.unique_integer([:positive])}")
    on_exit(fn -> File.rm_rf!(dir) end)
    dir
  end

  defp open(dir), do: start_supervised!({Store, data_dir: dir})
  defp close, do: stop_supervised!(Store)

  defp account(handle) do
    params =
      Map.merge(Accounts.secrets(), %{
        did: "did:web:" <> handle,
        handle: handle,
        password: "password"
      })

    {:ok, account} = Store.transact(&Accounts.create(&1, &2, params, @start))
    account
  end

  defp move(did, n) do
    {:ok, write} = Records.prepare(:create, @move, "move-#{n}", %{"command" => "MOVE #{n}"})
    {:ok, result} = Store.transact(&Records.write(&1, &2, did, [write], @start + n))
    result
  end

  defp records(did),
    do: Store.read(&Records.list(&1, &2, did, @move, %{limit: 100, reverse: true}))["records"]

  # A stream frame is two CBOR values: the header and the body.
  defp decode(frame) do
    {:ok, header, rest} = Cbor.decode(frame)
    {header, Cbor.decode!(rest)}
  end

  describe "the log file" do
    test "frames come back in sequence, and a damaged end is cut" do
      path = Path.join(tmp(), "test.log")
      {log, places} = path |> Log.open() |> Log.append(["one", "", "three"])
      assert Enum.map(places, &Log.read(log, &1)) == ["one", "", "three"]
      :file.close(log.fd)

      read = fn ->
        {log, payloads} =
          path |> Log.open() |> Log.fold([], fn payload, _, acc -> [payload | acc] end)

        :file.close(log.fd)
        {log.size, Enum.reverse(payloads)}
      end

      good = File.stat!(path).size
      assert read.() == {good, ["one", "", "three"]}

      # A frame that is not complete, as after a power cut.
      File.write!(path, <<0, 0, 0, 9, 1, 2, 3, 4, "part">>, [:append])
      assert read.() == {good, ["one", "", "three"]}
      assert File.stat!(path).size == good

      # A bit that changed in the last frame.
      data = File.read!(path)
      last = :binary.last(data)
      File.write!(path, <<binary_part(data, 0, good - 1)::binary, Bitwise.bxor(last, 1)>>)
      assert {size, ["one", ""]} = read.()
      assert size < good

      {log, [place]} =
        path
        |> Log.open()
        |> Log.fold(nil, fn _, _, _ -> nil end)
        |> elem(0)
        |> Log.append(["four"])

      assert Log.read(log, place) == "four"
      :file.close(log.fd)
      assert read.() |> elem(1) == ["one", "", "four"]
    end
  end

  describe "the store" do
    test "all data is there after a stop and a start" do
      dir = tmp()
      open(dir)
      alice = account("alice.pds.test")
      Enum.each(1..25, &move(alice.did, &1))
      before = {Store.state(), records(alice.did)}
      assert length(elem(before, 1)) == 25
      close()

      open(dir)
      assert {Store.state(), records(alice.did)} == before
      result = move(alice.did, 26)
      assert result.since == elem(before, 0).heads[alice.did].rev
      assert length(records(alice.did)) == 26
      close()

      # A power cut in the middle of the last transaction: the transaction is not there, and
      # the server starts with the state before it.
      events = Path.join(dir, "events.log")
      File.write!(events, binary_part(File.read!(events), 0, File.stat!(events).size - 5))
      open(dir)
      assert {Store.state(), records(alice.did)} == before
      assert move(alice.did, 26).head.rev > elem(before, 0).heads[alice.did].rev
    end

    test "a transaction that fails changes nothing" do
      open(nil)
      alice = account("alice.pds.test")
      before = Store.state()

      ExUnit.CaptureLog.capture_log(fn ->
        assert Store.transact(fn _, _ -> raise "broken" end) == {:error, :internal}
        assert Store.transact(fn _, load -> load.(Cid.of(:raw, "none")) end) == {:error, :internal}
      end)

      assert Store.state() == before
      assert move(alice.did, 1).ops |> length() == 1

      assert Store.transact(&Records.write(&1, &2, "did:web:none", [], @start)) ==
               {:error, :no_repo}

      assert Store.block(Cid.of(:raw, "none")) == nil
    end
  end

  describe "the event stream" do
    test "a new account gives identity, account and commit events" do
      open(nil)
      assert {:ok, []} = Store.subscribe(nil)
      alice = account("alice.pds.test")

      assert_receive {:firehose, identity}
      assert_receive {:firehose, active}
      assert_receive {:firehose, commit}

      assert decode(identity) ==
               {%{"op" => 1, "t" => "#identity"},
                %{
                  "seq" => 1,
                  "did" => alice.did,
                  "handle" => "alice.pds.test",
                  "time" => "2026-12-31T00:00:00.000Z"
                }}

      assert {%{"t" => "#account"}, %{"seq" => 2, "active" => true}} = decode(active)

      assert {%{"t" => "#commit"}, %{"seq" => 3, "ops" => [], "since" => nil, "repo" => did} = body} =
               decode(commit)

      assert did == alice.did
      refute Map.has_key?(body, "prevData")
    end

    test "a commit event holds the blocks to check the write and to undo it" do
      open(nil)
      alice = account("alice.pds.test")
      Enum.each(1..40, &move(alice.did, &1))
      before = Store.state().heads[alice.did]
      {:ok, []} = Store.subscribe(nil)
      result = move(alice.did, 41)

      assert_receive {:firehose, frame}
      assert {%{"op" => 1, "t" => "#commit"}, body} = decode(frame)

      assert %{
               "seq" => 44,
               "repo" => _,
               "rev" => rev,
               "since" => since,
               "commit" => commit,
               "prevData" => prev_data,
               "tooBig" => false,
               "rebase" => false,
               "blobs" => []
             } = body

      assert {rev, since, commit, prev_data} ==
               {result.head.rev, before.rev, result.head.commit, before.data}

      assert [
               %{
                 "action" => "create",
                 "path" => "com.kennerspiel.ora.move/move-41",
                 "cid" => record
               }
             ] = body["ops"]

      {:bytes, car} = body["blocks"]
      assert {:ok, [^commit], blocks} = Car.decode(car)
      blocks = Map.new(blocks)
      only = &Map.fetch!(blocks, &1)
      assert Repo.verify_commit(only.(commit), alice.key)
      %{"data" => data} = Cbor.decode!(only.(commit))
      assert Mst.get(data, "#{@move}/move-41", only) == record
      assert Cbor.decode!(only.(record))["command"] == "MOVE 41"
      # The reverse of the write, with the blocks of the event only, gives the tree before.
      {:ok, undone} = Mst.delete(data, "#{@move}/move-41", only)
      assert undone |> Mst.persist() |> elem(0) == prev_data
      assert map_size(blocks) < 12
    end

    test "a cursor gives the events after it, in batches, and a subscriber that stops is removed" do
      dir = tmp()
      open(dir)
      alice = account("alice.pds.test")
      Enum.each(1..450, &move(alice.did, &1))
      close()
      open(dir)

      seqs = fn frames -> Enum.map(frames, &(&1 |> decode() |> elem(1) |> Map.fetch!("seq"))) end
      assert {:more, frames, 200} = Store.subscribe(0)
      assert seqs.(frames) == Enum.to_list(1..200)
      assert {:more, frames, 400} = Store.subscribe(200)
      assert seqs.(frames) == Enum.to_list(201..400)
      assert {:ok, frames} = Store.subscribe(400)
      assert seqs.(frames) == Enum.to_list(401..453)
      assert Store.subscribe(453) == {:ok, []}
      assert Store.subscribe(454) == {:error, :future_cursor}

      task = Task.async(fn -> Store.subscribe(nil) end)
      assert Task.await(task) == {:ok, []}
      move(alice.did, 451)
      assert_receive {:firehose, frame}
      assert seqs.([frame]) == [454]
      refute_receive {:firehose, _}, 50
    end
  end

  test "a did:plc has the form of the directory" do
    {did, operation} =
      Pds.Did.plc_genesis(
        Keys.from_private(:p256, <<1::256>>),
        Keys.from_private(:k256, <<2::256>>),
        "alice.pds.test",
        "https://pds.test"
      )

    assert did =~ ~r/^did:plc:[a-z2-7]{24}$/

    assert operation["rotationKeys"] == [
             "did:key:zDnaepsL7AXenJkVYdkh5KuKsSU7Ykh7kyXaLLU7auN9FWSiZ"
           ]

    assert operation["prev"] == nil
    {:ok, signature} = Base.url_decode64(operation["sig"], padding: false)

    assert Keys.verify(
             :p256,
             Keys.from_private(:p256, <<1::256>>).pub,
             Cbor.encode(Map.delete(operation, "sig")),
             signature
           )
  end
end
