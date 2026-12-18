// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  ATLAS_ENTRIES,
  REGION_FILTERS,
  VIETNAM_MAP_HEIGHT,
  VIETNAM_MAP_WIDTH,
  filterAtlasMonuments,
  getAtlasMonuments,
  resolveAtlasMonuments,
} from "@/lib/atlas";
import { listMonuments } from "@/lib/monument";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { AtlasHome } from "@/ui/AtlasHome";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

afterEach(() => {
  cleanup();
});

describe("atlas catalogue", () => {
  it("lists the six monuments in catalogue order with year, region and map dot", () => {
    expect(ATLAS_ENTRIES.map((entry) => entry.id)).toEqual([
      "chua-mot-cot",
      "khue-van-cac",
      "thap-rua",
      "ngo-mon",
      "chua-cau",
      "chua-giac-lam",
    ]);
    expect(ATLAS_ENTRIES.map((entry) => entry.index)).toEqual([
      "01",
      "02",
      "03",
      "04",
      "05",
      "06",
    ]);
    expect(ATLAS_ENTRIES.map((entry) => entry.year)).toEqual([
      1049, 1805, 1886, 1833, 1593, 1744,
    ]);
    expect(ATLAS_ENTRIES.map((entry) => entry.region)).toEqual([
      "bac",
      "bac",
      "bac",
      "trung",
      "trung",
      "nam",
    ]);
    for (const entry of ATLAS_ENTRIES) {
      expect(entry.mapX).toBeGreaterThan(0);
      expect(entry.mapX).toBeLessThan(VIETNAM_MAP_WIDTH);
      expect(entry.mapY).toBeGreaterThan(0);
      expect(entry.mapY).toBeLessThan(VIETNAM_MAP_HEIGHT);
      expect(entry.name.vi.length).toBeGreaterThan(0);
      expect(entry.name.en.length).toBeGreaterThan(0);
      expect(entry.description.vi.length).toBeGreaterThan(0);
      expect(entry.description.en.length).toBeGreaterThan(0);
    }
  });

  it("marks a monument live only when it is registered in monuments.json", () => {
    const onlyChua = resolveAtlasMonuments(new Set(["chua-mot-cot"]));
    expect(onlyChua.map((entry) => entry.status)).toEqual([
      "live",
      "planned",
      "planned",
      "planned",
      "planned",
      "planned",
    ]);
    expect(onlyChua[0].partCount).toBe(13);
    expect(onlyChua[1].partCount).toBeNull();

    const both = resolveAtlasMonuments(
      new Set(["chua-mot-cot", "khue-van-cac"]),
    );
    expect(both[0].status).toBe("live");
    expect(both[1].status).toBe("live");

    const current = getAtlasMonuments();
    expect(current[0].status).toBe("live");
    const khueRegistered = listMonuments().some(
      (monument) => monument.id === "khue-van-cac",
    );
    expect(current[1].status).toBe(khueRegistered ? "live" : "planned");
  });

  it("filters the catalogue by region", () => {
    const all = getAtlasMonuments();
    expect(filterAtlasMonuments(all, "all")).toHaveLength(6);
    expect(
      filterAtlasMonuments(all, "bac").map((entry) => entry.id),
    ).toEqual(["chua-mot-cot", "khue-van-cac", "thap-rua"]);
    expect(
      filterAtlasMonuments(all, "trung").map((entry) => entry.id),
    ).toEqual(["ngo-mon", "chua-cau"]);
    expect(
      filterAtlasMonuments(all, "nam").map((entry) => entry.id),
    ).toEqual(["chua-giac-lam"]);
    expect(REGION_FILTERS.map((filter) => filter.label.vi)).toEqual([
      "Tất cả",
      "Bắc Bộ",
      "Trung Bộ",
      "Nam Bộ",
    ]);
    expect(REGION_FILTERS.map((filter) => filter.label.en)).toEqual([
      "All",
      "North",
      "Central",
      "South",
    ]);
  });
});

describe("AtlasHome", () => {
  it("renders the clean masthead, the map and six monument cards in English by default", () => {
    render(createElement(AtlasHome));

    expect(
      screen.getByRole("heading", {
        name: "3D Atlas of Vietnamese Heritage Architecture",
      }),
    ).toBeTruthy();
    expect(screen.getByText("TIMBER · MỘC BẢN")).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: "S-shaped map of Vietnam with its heritage monuments",
      }),
    ).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(6);

    // No finish toggle, no citation tagline and no AI feature cards on `/`.
    expect(screen.queryByRole("radiogroup", { name: "Finish" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Woodblock" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Finished" })).toBeNull();
    expect(screen.queryByText(/Có trích dẫn tư liệu gốc/)).toBeNull();
    expect(screen.queryByText(/Đồng bộ/)).toBeNull();
    expect(screen.queryByText(/Data-Driven/)).toBeNull();

    // No CAD technical jargon on the museum cards.
    expect(screen.queryByText(/CAD parts/)).toBeNull();
    expect(screen.queryByText(/CAD model in preparation/)).toBeNull();
    expect(
      screen.getByText("The oldest pagoda in Ho Chi Minh City."),
    ).toBeTruthy();
  });

  it("opens live monuments from their card and from their map dot", () => {
    render(createElement(AtlasHome));
    const openLinks = screen.getAllByRole("link", {
      name: "Open 3D room →",
    });
    expect(openLinks[0].getAttribute("href")).toBe(
      "/monument/chua-mot-cot",
    );
    const dot = screen.getByRole("link", {
      name: /One Pillar Pagoda.*Live 3D/,
    });
    expect(dot.getAttribute("href")).toBe("/monument/chua-mot-cot");

    const khue = getAtlasMonuments()[1];
    if (khue.status === "live") {
      expect(
        screen.getByRole("link", { name: /Khue Van Cac.*Live 3D/ }).getAttribute(
          "href",
        ),
      ).toBe("/monument/khue-van-cac");
    } else {
      expect(
        screen.getByRole("button", { name: /Khue Van Cac.*In progress/ }),
      ).toBeTruthy();
    }
  });

  it("syncs map and card highlight both ways and selects planned monuments", () => {
    render(createElement(AtlasHome));
    const card = screen
      .getAllByRole("article")
      .find((node) => node.getAttribute("data-monument") === "thap-rua");
    expect(card?.getAttribute("data-active")).toBe("false");
    const thapRuaLive = listMonuments().some(
      (monument) => monument.id === "thap-rua",
    );
    const dot = thapRuaLive
      ? screen.getByRole("link", { name: /Turtle Tower.*Live 3D/ })
      : screen.getByRole("button", { name: /Turtle Tower/ });
    expect(dot.getAttribute("data-active")).toBe("false");

    if (card !== undefined) {
      fireEvent.mouseEnter(card);
    }
    expect(dot.getAttribute("data-active")).toBe("true");
    if (card !== undefined) {
      fireEvent.mouseLeave(card);
    }
    expect(dot.getAttribute("data-active")).toBe("false");

    if (thapRuaLive) {
      expect(dot.getAttribute("href")).toBe("/monument/thap-rua");
    } else {
      fireEvent.click(dot);
      expect(card?.getAttribute("data-active")).toBe("true");
      expect(screen.getAllByText(/Tháp Rùa/).length).toBeGreaterThan(0);
    }
  });

  it("filters cards and map dots by region", () => {
    render(createElement(AtlasHome));
    fireEvent.click(screen.getByRole("button", { name: "Central" }));
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getByText("Ngọ Môn")).toBeTruthy();
    expect(screen.getByText("Chùa Cầu")).toBeTruthy();
    expect(screen.queryByText("Tháp Rùa")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "South" }));
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByText("Chùa Giác Lâm")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getAllByRole("article")).toHaveLength(6);
  });

  it("switches the whole atlas to Vietnamese", () => {
    render(createElement(AtlasHome));
    fireEvent.click(screen.getByText("Việt"));
    expect(
      screen.getByRole("heading", {
        name: "Atlat 3D Kiến trúc Di sản Việt Nam",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Trung Bộ" })).toBeTruthy();
    expect(screen.getAllByText("Trong lộ trình").length).toBeGreaterThan(0);
    expect(
      screen.getByText("Ngôi chùa cổ nhất Thành phố Hồ Chí Minh."),
    ).toBeTruthy();
    expect(screen.queryByText(/cấu kiện CAD/)).toBeNull();
    expect(screen.queryByText(/Mô hình CAD đang chuẩn bị/)).toBeNull();
  });
});
