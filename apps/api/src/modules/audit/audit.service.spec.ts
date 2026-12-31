import { sanitiseJson, toJson } from "./audit.service";

describe("sanitiseJson", () => {
  it("removes secrets at any depth", () => {
    const input = {
      email: "staff@example.com",
      password: "hunter2",
      nested: { access_token: "abc", refreshToken: "def", api_key: "ghi", keep: 1 },
      list: [{ cookie: "session=1", ok: true }],
    };

    expect(sanitiseJson(input)).toEqual({
      email: "staff@example.com",
      nested: { keep: 1 },
      list: [{ ok: true }],
    });
  });

  it("keeps ordinary clinical fields", () => {
    const input = { diagnosis: "appendicitis", vitalSigns: { heartRate: 90 } };
    expect(sanitiseJson(input)).toEqual(input);
  });
});

describe("toJson", () => {
  it("serialises dates and bigints", () => {
    const value = { at: new Date("2026-12-25T00:00:00.000Z"), id: 10n };
    expect(toJson(value)).toEqual({ at: "2026-12-25T00:00:00.000Z", id: "10" });
  });
});
