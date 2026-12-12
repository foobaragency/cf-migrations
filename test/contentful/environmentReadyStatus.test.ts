import { checkEnvironmentReadyStatus } from "../../lib/contentful/environments"
import { getClient } from "../../lib/contentful/client"

jest.mock("../../lib/contentful/client")
jest.mock("../../lib/logger")

const options = {
  accessToken: "foo",
  spaceId: "foo",
  environmentId: "release-2",
}

// The last status repeats for every further call.
function mockEnvironmentStatuses(statuses: string[]) {
  const toEnvironment = (status: string) => ({
    sys: { status: { sys: { id: status } } },
  })
  const get = jest
    .fn()
    .mockResolvedValue(toEnvironment(statuses[statuses.length - 1]))
  statuses.forEach(status => get.mockResolvedValueOnce(toEnvironment(status)))
  jest.mocked(getClient).mockReturnValue({ environment: { get } } as never)

  return get
}

describe("checkEnvironmentReadyStatus", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it("waits until the environment is ready", async () => {
    const get = mockEnvironmentStatuses(["queued", "queued", "ready"])

    const result = checkEnvironmentReadyStatus(options, 300)
    await jest.runAllTimersAsync()

    await expect(result).resolves.toBe(true)
    expect(get).toHaveBeenCalledTimes(3)
  })

  it("gives up when the timeout is used up", async () => {
    const get = mockEnvironmentStatuses(["queued"])

    const result = checkEnvironmentReadyStatus(options, 2)
    const assertion = expect(result).rejects.toThrow(
      'Unable to make sure that environment "release-2" status is ready'
    )
    await jest.runAllTimersAsync()

    await assertion
    expect(get).toHaveBeenCalledTimes(3)
  })

  it("does not wait forever on a fractional timeout", async () => {
    const get = mockEnvironmentStatuses(["queued"])

    const result = checkEnvironmentReadyStatus(options, 0.5)
    const assertion = expect(result).rejects.toThrow(
      'Unable to make sure that environment "release-2" status is ready'
    )
    await jest.advanceTimersByTimeAsync(10_000)

    await assertion
    expect(get).toHaveBeenCalledTimes(2)
  })
})
