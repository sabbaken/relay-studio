#!/usr/bin/env bash
set -euo pipefail

image="${1:?Pass the image reference to smoke test}"
smoke_password="relay-container-smoke"
smoke_image="R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
volume="$(docker volume create)"
container=""
cleanup() {
  if [[ -n "$container" ]]; then
    docker rm --force "$container" >/dev/null
  fi
  docker volume rm "$volume" >/dev/null
}
trap cleanup EXIT

start_api() {
  container="$(docker run --detach --env "RELAY_STUDIO_PASSWORD=$smoke_password" --mount "type=volume,source=$volume,target=/data" "$image")"
  for ((attempt = 0; attempt < 30; attempt++)); do
    if docker exec "$container" node -e '
      fetch("http://127.0.0.1:3000/v1/banners?productId=smoke&format=wide")
        .then(async (response) => {
          if (!response.ok || (await response.json()).banner !== null) process.exitCode = 1;
        })
        .catch(() => { process.exitCode = 1; });
    '; then
      return
    fi
    sleep 1
  done
  docker logs "$container"
  return 1
}

start_api
asset_id="$(docker exec "$container" node --input-type=module -e '
  const [password, image] = process.argv.slice(1);
  const api = "http://127.0.0.1:3000";
  const session = await fetch(api + "/studio/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!session.ok) throw new Error("Studio login failed: " + session.status);
  const { token } = await session.json();
  const body = new FormData();
  body.append("file", new Blob([Buffer.from(image, "base64")]), "smoke.gif");
  const upload = await fetch(api + "/studio/assets", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    body,
  });
  if (!upload.ok) throw new Error("Image upload failed: " + upload.status);
  console.log((await upload.json()).id);
' "$smoke_password" "$smoke_image")"
docker rm --force "$container" >/dev/null
container=""
start_api
docker exec "$container" node --input-type=module -e '
  const [assetId, image] = process.argv.slice(1);
  const response = await fetch("http://127.0.0.1:3000/media/" + assetId);
  if (!response.ok || Buffer.from(await response.arrayBuffer()).toString("base64") !== image) {
    throw new Error("Failed to retrieve the uploaded image after container replacement");
  }
' "$asset_id" "$smoke_image"
