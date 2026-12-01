import { describe, expect, it } from "vitest";

import {
  adjustTabCounts,
  belongsToJobsTab,
  countNewVacancies,
  isRecentFavorite,
  parseJobsTab,
  patchVacancy,
  placeVacancy,
  type VacancyListItem,
} from "./vacancy-list";

function vacancy(
  marks: Pick<VacancyListItem, "isRead" | "isFavorite" | "closedAt">,
): VacancyListItem {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    title: "Designer",
    url: "https://example.com/jobs/1",
    location: null,
    companyName: "Acme",
    firstDetectedAt: new Date("2026-11-18T10:00:00Z"),
    favoritedAt: null,
    isApplied: false,
    ...marks,
  };
}

const CLOSED = new Date("2026-11-18T12:00:00Z");

describe("belongsToJobsTab", () => {
  // The same table as in the tab query (src/server/vacancies/list.ts): after an
  // action a row either stays in the tab or leaves it without a reread.
  const cases: Array<[string, VacancyListItem, JobsTabs]> = [
    [
      "an active unread one",
      vacancy({ isRead: false, isFavorite: false, closedAt: null }),
      { unread: true, read: false, favorites: false, all: true },
    ],
    [
      "an active read one",
      vacancy({ isRead: true, isFavorite: false, closedAt: null }),
      { unread: false, read: true, favorites: false, all: true },
    ],
    [
      "an active read favorite",
      vacancy({ isRead: true, isFavorite: true, closedAt: null }),
      { unread: false, read: true, favorites: true, all: true },
    ],
    [
      "a closed unread favorite",
      vacancy({ isRead: false, isFavorite: true, closedAt: CLOSED }),
      { unread: false, read: false, favorites: true, all: false },
    ],
  ];

  for (const [name, item, expected] of cases) {
    it(`places ${name}`, () => {
      expect({
        unread: belongsToJobsTab(item, "unread"),
        read: belongsToJobsTab(item, "read"),
        favorites: belongsToJobsTab(item, "favorites"),
        all: belongsToJobsTab(item, "all"),
      }).toEqual(expected);
    });
  }
});

type JobsTabs = Record<"unread" | "read" | "favorites" | "all", boolean>;

describe("parseJobsTab", () => {
  it("reads every known tab", () => {
    expect(parseJobsTab("unread")).toBe("unread");
    expect(parseJobsTab("read")).toBe("read");
    expect(parseJobsTab("favorites")).toBe("favorites");
    expect(parseJobsTab("all")).toBe("all");
  });

  it("falls back to Unread for anything else", () => {
    // The value comes from the address or a Server Action argument: the default tab
    // is better than an error.
    expect(parseJobsTab(undefined)).toBe("unread");
    expect(parseJobsTab("Read")).toBe("unread");
    expect(parseJobsTab(["read"])).toBe("unread");
    expect(parseJobsTab(42)).toBe("unread");
  });
});

describe("patchVacancy", () => {
  const first = vacancy({ isRead: false, isFavorite: false, closedAt: null });
  const second = {
    ...vacancy({ isRead: false, isFavorite: false, closedAt: null }),
    id: "00000000-0000-4000-8000-000000000002",
  };

  it("changes the marks of one vacancy and keeps its place", () => {
    const patched = patchVacancy([first, second], {
      id: second.id,
      changes: { isRead: true },
    });

    expect(patched.map((item) => item.id)).toEqual([first.id, second.id]);
    expect(patched[1]).toEqual({ ...second, isRead: true });
    expect(patched[0]).toBe(first);
  });

  it("leaves the list as it is when the vacancy is not shown", () => {
    const list = [first];

    expect(
      patchVacancy(list, { id: second.id, changes: { isFavorite: true } }),
    ).toEqual(list);
  });
});

describe("countNewVacancies", () => {
  // The list order is as in the tab query: the detection date, then id, both
  // descending. Vacancies of one check have one date.
  function found(id: number, at: string): VacancyListItem {
    return {
      ...vacancy({ isRead: false, isFavorite: false, closedAt: null }),
      id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
      firstDetectedAt: new Date(at),
    };
  }

  const EARLIER = "2026-11-18T10:00:00Z";
  const LATER = "2026-11-19T10:00:00Z";

  it("finds nothing new when the fresh page is what is shown", () => {
    const shown = [found(3, EARLIER), found(2, EARLIER)];

    expect(countNewVacancies(shown, [...shown], "unread")).toBe(0);
  });

  it("counts vacancies found after the list was shown", () => {
    const shown = [found(3, EARLIER), found(2, EARLIER)];
    const fresh = [found(1, LATER), found(9, LATER), ...shown];

    expect(countNewVacancies(shown, fresh, "unread")).toBe(2);
  });

  it("counts a vacancy that lands between the shown ones", () => {
    // The check is still running: the new vacancy has the same date as the shown
    // ones, and by id it lands in the middle of the list, not at the top.
    const shown = [found(5, LATER), found(3, LATER)];
    const fresh = [found(5, LATER), found(4, LATER), found(3, LATER)];

    expect(countNewVacancies(shown, fresh, "unread")).toBe(1);
  });

  it("ignores vacancies that moved up from the next portion", () => {
    // A row was read in Unread, and the next one, not shown yet, moved up into the
    // first page. It is not new: Load more will show it.
    const shown = [found(5, EARLIER), found(3, EARLIER)];
    const fresh = [found(5, EARLIER), found(3, EARLIER), found(2, EARLIER)];

    expect(countNewVacancies(shown, fresh, "unread")).toBe(0);
  });

  it("does not count shown vacancies that left the fresh page", () => {
    // The mark reached the server: the row left the tab but is still in the shown
    // list. It is not a new vacancy.
    const shown = [found(5, EARLIER), found(3, EARLIER)];

    expect(countNewVacancies(shown, [found(3, EARLIER)], "unread")).toBe(0);
  });

  it("orders Favorites by when vacancies were added", () => {
    // In Favorites a fresh favorite is at the top, even though the vacancy itself
    // was found long ago: added in another browser tab, it is new to the shown list.
    const OLD = "2026-11-01T10:00:00Z";
    const favorite = (id: number, detected: string, added: string) => ({
      ...found(id, detected),
      isFavorite: true,
      favoritedAt: new Date(added),
    });
    const shown = [favorite(5, EARLIER, LATER), favorite(3, EARLIER, EARLIER)];
    const fresh = [favorite(9, OLD, "2026-11-20T10:00:00Z"), ...shown];

    expect(countNewVacancies(shown, fresh, "favorites")).toBe(1);
  });

  it("counts the whole fresh page when nothing is shown", () => {
    expect(
      countNewVacancies([], [found(2, LATER), found(1, LATER)], "unread"),
    ).toBe(2);
  });
});

describe("adjustTabCounts", () => {
  const counts = { unread: 3, read: 5, favorites: 2, all: 8 };
  const unread = vacancy({ isRead: false, isFavorite: false, closedAt: null });

  it("keeps the counts while nothing is pending", () => {
    expect(adjustTabCounts(counts, [unread], [unread])).toEqual(counts);
  });

  it("moves a vacancy marked as read from Unread to Read", () => {
    const read = { ...unread, isRead: true };

    expect(adjustTabCounts(counts, [unread], [read])).toEqual({
      unread: 2,
      read: 6,
      favorites: 2,
      all: 8,
    });
  });

  it("adds a starred vacancy to Favorites only", () => {
    const starred = { ...unread, isFavorite: true };

    expect(adjustTabCounts(counts, [unread], [starred])).toEqual({
      unread: 3,
      read: 5,
      favorites: 3,
      all: 8,
    });
  });

  it("matches rows by id, not by position", () => {
    const other = { ...unread, id: "00000000-0000-4000-8000-000000000002" };
    const read = { ...unread, isRead: true };

    expect(adjustTabCounts(counts, [unread, other], [other, read])).toEqual({
      unread: 2,
      read: 6,
      favorites: 2,
      all: 8,
    });
  });

  it("never goes below zero", () => {
    const read = { ...unread, isRead: true };
    const empty = { unread: 0, read: 0, favorites: 0, all: 0 };

    expect(adjustTabCounts(empty, [unread], [read]).unread).toBe(0);
  });
});

describe("isRecentFavorite", () => {
  const NOW = new Date("2026-11-25T08:00:00Z");
  const favorite = (added: string | null) => ({
    favoritedAt: added === null ? null : new Date(added),
  });

  it("is true for a vacancy added to Favorites within the last 12 hours", () => {
    // Yesterday evening is fresh too: the window is rolling, not a calendar day.
    expect(isRecentFavorite(favorite("2026-11-24T22:00:00Z"), NOW)).toBe(true);
  });

  it("is false once 12 hours have passed", () => {
    expect(isRecentFavorite(favorite("2026-11-24T20:00:00Z"), NOW)).toBe(false);
  });

  it("is false without the date it was added", () => {
    expect(isRecentFavorite(favorite(null), NOW)).toBe(false);
  });
});

describe("placeVacancy", () => {
  const at = (id: number, detected: string, added: string | null = null) => ({
    ...vacancy({ isRead: false, isFavorite: added !== null, closedAt: null }),
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    firstDetectedAt: new Date(detected),
    favoritedAt: added === null ? null : new Date(added),
  });
  const ids = (items: { id: string }[]) => items.map((item) => item.id.at(-1));

  it("puts a row back where the list order puts it", () => {
    // Undo after Mark as read: the row goes back to its place in Unread.
    const list = [at(3, "2026-11-20T10:00:00Z"), at(1, "2026-11-18T10:00:00Z")];

    expect(
      ids(placeVacancy(list, at(2, "2026-11-19T10:00:00Z"), "unread")),
    ).toEqual(["3", "2", "1"]);
  });

  it("orders Favorites by when vacancies were added", () => {
    const list = [
      at(3, "2026-11-01T10:00:00Z", "2026-11-22T10:00:00Z"),
      at(1, "2026-11-19T10:00:00Z", "2026-11-20T10:00:00Z"),
    ];
    const back = at(2, "2026-11-23T10:00:00Z", "2026-11-21T10:00:00Z");

    expect(ids(placeVacancy(list, back, "favorites"))).toEqual(["3", "2", "1"]);
  });

  it("replaces the row that is already shown", () => {
    const list = [at(2, "2026-11-19T10:00:00Z"), at(1, "2026-11-18T10:00:00Z")];
    const changed = { ...at(2, "2026-11-19T10:00:00Z"), title: "Renamed" };

    const placed = placeVacancy(list, changed, "all");

    expect(ids(placed)).toEqual(["2", "1"]);
    expect(placed[0].title).toBe("Renamed");
  });

  it("leaves out a row that does not belong to the tab", () => {
    const list = [at(1, "2026-11-18T10:00:00Z")];
    const read = { ...at(2, "2026-11-19T10:00:00Z"), isRead: true };

    expect(ids(placeVacancy(list, read, "unread"))).toEqual(["1"]);
  });
});
