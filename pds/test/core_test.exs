defmodule Pds.CoreTest do
  use ExUnit.Case, async: true
  alias Pds.{Base58, Car, Cbor, Cid, Json, Keys, Lex, Tid, Varint}

  test "a varint goes to bytes and back" do
    assert Varint.encode(0) == <<0>>
    assert Varint.encode(300) == <<0xAC, 0x02>>

    assert Enum.all?(
             [0, 1, 127, 128, 300, 65_535, 1_000_000_007],
             &(Varint.decode(Varint.encode(&1)) == {&1, ""})
           )

    assert Varint.decode(<<0x80>>) == :error
  end

  test "DAG-CBOR writes the shortest form and sorts map keys by length, then bytes" do
    assert Cbor.encode(%{"bb" => 1, "a" => 2, "c" => 3}) ==
             <<0xA3, 0x61, ?a, 2, 0x61, ?c, 3, 0x62, ?b, ?b, 1>>

    assert Cbor.encode([0, 23, 24, 255, 256, -1, -25]) ==
             <<0x87, 0, 23, 24, 24, 24, 255, 25, 1, 0, 0x20, 0x38, 24>>

    assert Cbor.encode(%{e: [], l: nil}) == <<0xA2, 0x61, ?e, 0x80, 0x61, ?l, 0xF6>>
  end

  test "DAG-CBOR decodes what it encodes" do
    cid = Cid.of(:dag_cbor, "x")

    value = %{
      "text" => "héllo",
      "n" => [1, -2, 1 <<< 40],
      "b" => {:bytes, <<0, 255>>},
      "link" => cid,
      "t" => true,
      "f" => false,
      "z" => nil,
      "m" => %{"k" => []}
    }

    assert Cbor.decode!(Cbor.encode(value)) == value
    assert Cbor.decode(<<0x9F, 0xFF>>) == :error
    assert Cbor.decode(<<0x62, 0xFF, 0xFF>>) == :error
    assert_raise FunctionClauseError, fn -> apply(Cbor, :encode, [1.5]) end
  end

  test "a CID has the text form of the network" do
    cid = Cid.of(:dag_cbor, Cbor.encode(%{e: [], l: nil}))
    assert to_string(cid) == "bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm"
    assert Cid.decode(to_string(cid)) == {:ok, cid}
    assert Cid.decode("bafynope") == :error
    assert String.starts_with?(to_string(Cid.of(:raw, "blob")), "bafkrei")
  end

  test "a TID sorts by time and never goes back" do
    assert Tid.encode(0, 0) == "2222222222222"
    assert Tid.decode(Tid.encode(1_700_000_000_000_000, 7)) == {1_700_000_000_000_000, 7}
    assert Tid.encode(1_700_000_000_000_000) < Tid.encode(1_700_000_000_000_001)
    later = Tid.encode(1_800_000_000_000_000, 3)
    assert Tid.next(later, 1_700_000_000_000_000, 3) > later
    assert Tid.next(nil, 5, 0) == Tid.encode(5, 0)
    assert Tid.valid?("3jqfcqzm3fo2j")
    refute Tid.valid?("3jqfcqzm3fo2")
    refute Tid.valid?("zzzzzzzzzzzzz")
  end

  test "base58 goes to text and back" do
    assert Base58.encode("hello world") == "StV1DL6CwTryKyV"
    assert Base58.encode(<<0, 0, 1>>) == "112"
    assert Base58.decode("112") == {:ok, <<0, 0, 1>>}
    assert Base58.decode("0OIl") == :error
  end

  test "a did:key is the same as the reference vectors" do
    k256 =
      Keys.from_private(
        :k256,
        Base.decode16!("9085d2bef69286a6cbb51623c8fa258629945cd55ca705cc4e66700396894e0c",
          case: :lower
        )
      )

    assert Keys.did_key(k256) == "did:key:zQ3shokFTS3brHcDQrn82RUDfCZESWL1ZdCEJwekUDPQiYBme"
    # The private key 1: the public key is the base point of the curve.
    assert Keys.did_key(Keys.from_private(:p256, <<1::256>>)) ==
             "did:key:zDnaepsL7AXenJkVYdkh5KuKsSU7Ykh7kyXaLLU7auN9FWSiZ"
  end

  test "a signature has a low s and the key verifies it" do
    for curve <- [:p256, :k256] do
      key = Keys.generate(curve)
      signature = Keys.sign(key, "message")
      assert byte_size(signature) == 64
      assert Keys.verify(curve, key.pub, "message", signature)
      refute Keys.verify(curve, key.pub, "other", signature)
      refute Keys.verify(curve, Keys.generate(curve).pub, "message", signature)
    end
  end

  test "JSON goes to text and back" do
    value = %{
      "a" => [1, -2, 3.5, true, false, nil],
      "b" => %{"c" => "line\n\"q\" \\ é 😀"},
      "d" => ""
    }

    assert Json.decode(Json.encode(value)) == {:ok, value}
    assert Json.encode(%{b: 1, a: [%{}]}) == ~s({"a":[{}],"b":1})

    assert Json.decode(~s( {"u":"\\u00e9\\ud83d\\ude00","n":1e2,"m":-0.5} )) ==
             {:ok, %{"u" => "é😀", "n" => 100.0, "m" => -0.5}}

    assert Enum.all?(
             ["", "{", "[1,]", ~s({"a":1,}), "nul", ~s("\\x"), "1 2", ~s({a:1})],
             &(Json.decode(&1) == :error)
           )
  end

  test "JSON that is too deep is refused" do
    deep = fn n -> String.duplicate("[", n) <> String.duplicate("]", n) end
    assert {:ok, _} = Json.decode(deep.(60))
    assert Json.decode(deep.(70)) == :error
    assert Json.decode(String.duplicate("[", 1_000_000)) == :error
  end

  test "links and bytes change form between JSON and CBOR data" do
    cid = Cid.of(:raw, "blob")

    json = %{
      "ref" => %{"$link" => to_string(cid)},
      "raw" => %{"$bytes" => "AAE"},
      "list" => [1, "a", nil]
    }

    assert {:ok, data} = Lex.from_json(json)
    assert data == %{"ref" => cid, "raw" => {:bytes, <<0, 1>>}, "list" => [1, "a", nil]}
    assert Lex.to_json(data) == json
    assert Lex.from_json(%{"n" => 1.5}) == :error
    assert Lex.from_json(%{"$link" => "nope"}) == :error
  end

  test "a CAR file keeps its root and blocks, and refuses a wrong block" do
    blocks = Enum.map(["one", "two"], &{Cid.of(:dag_cbor, Cbor.encode(&1)), Cbor.encode(&1)})
    [{root, _} | _] = blocks
    car = Car.encode(root, blocks)
    assert Car.decode(car) == {:ok, [root], blocks}
    assert Car.decode(binary_part(car, 0, byte_size(car) - 1)) == :error
    assert Car.decode(Car.encode(root, [{root, "wrong"}])) == :error
  end

  defp unquote(:<<<)(a, b), do: Bitwise.bsl(a, b)
end
