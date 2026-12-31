defmodule Pds.Did do
  @moduledoc "DID documents, `did:web` names and the first operation of a `did:plc`."
  alias Pds.{Cbor, Keys}

  @doc "The `did:web` of a host name."
  def web(host), do: "did:web:" <> host

  @doc "The DID document of an account, as a `did:web` host serves it."
  def document(%{did: did, handle: handle, key: key}, endpoint) do
    %{
      "@context" => [
        "https://www.w3.org/ns/did/v1",
        "https://w3id.org/security/multikey/v1"
      ],
      "id" => did,
      "alsoKnownAs" => ["at://" <> handle],
      "verificationMethod" => [
        %{
          "id" => did <> "#atproto",
          "type" => "Multikey",
          "controller" => did,
          "publicKeyMultibase" => Keys.multibase(key)
        }
      ],
      "service" => [service(endpoint)]
    }
  end

  @doc "The DID document of the server: it has no key and no handle."
  def server_document(hostname, endpoint),
    do: %{
      "@context" => ["https://www.w3.org/ns/did/v1"],
      "id" => web(hostname),
      "service" => [service(endpoint)]
    }

  defp service(endpoint),
    do: %{
      "id" => "#atproto_pds",
      "type" => "AtprotoPersonalDataServer",
      "serviceEndpoint" => endpoint
    }

  @doc """
  The first operation of a `did:plc`, signed by the rotation key, and the DID that it makes.

  The DID is the first 24 characters of the base32 SHA-256 of the signed operation.
  Send the operation as JSON to `<plc_url>/<did>`.
  """
  @spec plc_genesis(Keys.t(), Keys.t(), String.t(), String.t()) :: {String.t(), map}
  def plc_genesis(rotation_key, signing_key, handle, endpoint) do
    unsigned = %{
      "type" => "plc_operation",
      "rotationKeys" => [Keys.did_key(rotation_key)],
      "verificationMethods" => %{"atproto" => Keys.did_key(signing_key)},
      "alsoKnownAs" => ["at://" <> handle],
      "services" => %{
        "atproto_pds" => %{"type" => "AtprotoPersonalDataServer", "endpoint" => endpoint}
      },
      "prev" => nil
    }

    signature =
      rotation_key |> Keys.sign(Cbor.encode(unsigned)) |> Base.url_encode64(padding: false)

    operation = Map.put(unsigned, "sig", signature)

    did =
      :sha256
      |> :crypto.hash(Cbor.encode(operation))
      |> Base.encode32(case: :lower, padding: false)
      |> binary_part(0, 24)

    {"did:plc:" <> did, operation}
  end
end
