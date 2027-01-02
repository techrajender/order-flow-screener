import {
  canImportLocalOrders,
  forgetPrefsUser,
  prefsBelongToOtherUser,
  rememberPrefsUser,
} from "@/lib/auth/prefsUser";

describe("local order cache ownership", () => {
  const store = new Map<string, string>();

  beforeAll(() => {
    Object.defineProperty(globalThis, "window", {
      value: globalThis,
      configurable: true,
    });
    Object.defineProperty(globalThis, "localStorage", {
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
      configurable: true,
    });
  });

  beforeEach(() => {
    store.clear();
    forgetPrefsUser();
  });

  it("lets a user import only their own tagged cache", () => {
    rememberPrefsUser("usr-admin");
    expect(canImportLocalOrders("usr-admin", "superadmin")).toBe(true);
    expect(canImportLocalOrders("usr-other", "user")).toBe(false);
    expect(prefsBelongToOtherUser("usr-other")).toBe(true);
  });

  it("does not copy an untagged cache into a second user's empty history", () => {
    expect(canImportLocalOrders("usr-other", "user")).toBe(false);
    expect(canImportLocalOrders("usr-admin", "superadmin")).toBe(true);
  });
});
