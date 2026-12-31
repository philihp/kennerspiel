defmodule Pds.HttpClientTest do
  use ExUnit.Case, async: true
  alias Pds.HttpClient

  test "only public HTTPS hosts are called" do
    refused = &(HttpClient.public?(URI.parse(&1)) == {:error, :not_public})
    assert refused.("http://example.com/client.json")
    assert refused.("https://127.0.0.1/client.json")
    assert refused.("https://192.168.1.1/client.json")
    assert refused.("https://localhost/client.json")
    assert refused.("https://router/client.json")
    assert refused.("https://[::1]/client.json")
    assert HttpClient.get("https://10.0.0.1/x") == {:error, :not_public}
    assert HttpClient.post_json("http://plc.test/did", "{}") == {:error, :not_public}
  end

  test "addresses of private networks are known" do
    private = [
      {10, 1, 2, 3},
      {127, 0, 0, 1},
      {169, 254, 1, 1},
      {172, 16, 0, 1},
      {172, 31, 255, 255},
      {192, 168, 0, 1},
      {100, 64, 0, 1},
      {0, 0, 0, 0},
      {224, 0, 0, 1}
    ]

    public = [{8, 8, 8, 8}, {172, 32, 0, 1}, {192, 169, 0, 1}, {100, 128, 0, 1}, {1, 1, 1, 1}]
    assert Enum.all?(private, &HttpClient.private?/1)
    refute Enum.any?(public, &HttpClient.private?/1)
  end
end
