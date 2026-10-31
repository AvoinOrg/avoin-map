import http from 'node:http'

// Test-only cleanup on the doctor's disposable HTTP fixture. Node's raw path
// preserves opaque dot keys; fetch/URL normalization would address another path.
// The production dot-key bridge deliberately does not expose DELETE.
export const deleteFixtureBuilding = ({
  origin,
  buildingKey,
  token,
  etag,
}: {
  origin: string
  buildingKey: string
  token: string
  etag: string
}) =>
  new Promise<number>((resolve, reject) => {
    const request = http.request(
      origin,
      {
        method: 'DELETE',
        path:
          '/energy-data/user/buildings/' +
          encodeURIComponent(buildingKey) +
          '?personal_schema_version=2',
        headers: {
          Authorization: `Bearer ${token}`,
          'If-Match': etag,
        },
      },
      (response) => {
        response.on('error', reject)
        response.on('end', () => resolve(response.statusCode ?? 0))
        response.resume()
      }
    )
    request.setTimeout(15_000, () =>
      request.destroy(new Error('Fixture cleanup timed out'))
    )
    request.on('error', reject)
    request.end()
  })
