import type { Bilingual, Lang } from "@/lib/data/schema";

export type StringKey =
  | "app.tagline"
  | "lang.switch"
  | "webgl.unavailable"
  | "lighting.dusk"
  | "lighting.day"
  | "explode.open"
  | "explode.close"
  | "explode.building"
  | "parts.label"
  | "info.estimated"
  | "info.sources"
  | "info.close"
  | "timeline.label"
  | "timeline.formUndocumented"
  | "guide.title"
  | "guide.pill"
  | "guide.placeholder"
  | "guide.ask"
  | "guide.offline"
  | "guide.notCovered"
  | "guide.suggested"
  | "guide.badInput"
  | "guide.noSource"
  | "dock.label"
  | "dock.guideTab"
  | "panel.collapse"
  | "interface.hide"
  | "interface.show";

export const STRINGS: Record<StringKey, Bilingual> = {
  "app.tagline": {
    vi: "Một công trình Việt Nam, kể lại bằng không gian ba chiều.",
    en: "A Vietnamese landmark, told in three dimensions.",
  },
  "lang.switch": {
    vi: "Ngôn ngữ",
    en: "Language",
  },
  "webgl.unavailable": {
    vi: "Trình duyệt của bạn không hỗ trợ WebGL nên không thể hiển thị cảnh 3D. Bạn vẫn có thể xem dòng thời gian và trò chuyện với hướng dẫn viên.",
    en: "Your browser does not support WebGL, so the 3D scene cannot be shown. You can still read the timeline and chat with the guide.",
  },
  "lighting.dusk": {
    vi: "Hoàng hôn",
    en: "Dusk",
  },
  "lighting.day": {
    vi: "Ban ngày",
    en: "Day",
  },
  "explode.open": {
    vi: "Tách kết cấu",
    en: "Explode joinery",
  },
  "explode.close": {
    vi: "Lắp lại",
    en: "Reassemble",
  },
  "explode.building": {
    vi: "Đang dựng chùa",
    en: "Building the pagoda",
  },
  "parts.label": {
    vi: "Bộ phận",
    en: "Parts",
  },
  "info.estimated": {
    vi: "ước tính",
    en: "estimate",
  },
  "info.sources": {
    vi: "Nguồn",
    en: "Sources",
  },
  "info.close": {
    vi: "Đóng",
    en: "Close",
  },
  "timeline.label": {
    vi: "Dòng thời gian",
    en: "Timeline",
  },
  "timeline.formUndocumented": {
    vi: "Hình dạng của giai đoạn này không có tư liệu đo đạc; phần mô hình là ước lệ.",
    en: "The shape in this era is not documented; the model here is an approximation.",
  },
  "guide.title": {
    vi: "Hướng dẫn viên",
    en: "Guide",
  },
  "guide.pill": {
    vi: "Hỏi hướng dẫn viên",
    en: "Ask the guide",
  },
  "guide.placeholder": {
    vi: "Hỏi về Chùa Một Cột…",
    en: "Ask about the One Pillar Pagoda…",
  },
  "guide.ask": {
    vi: "Gửi câu hỏi",
    en: "Ask",
  },
  "guide.offline": {
    vi: "Hướng dẫn viên đang ngoại tuyến. Dưới đây là một số câu trả lời có sẵn.",
    en: "The guide is offline. Here are some ready-made answers.",
  },
  "guide.notCovered": {
    vi: "Tôi không biết; tư liệu hiện có không đề cập đến điều này.",
    en: "I don't know; the available sources do not cover this.",
  },
  "guide.suggested": {
    vi: "Câu hỏi gợi ý",
    en: "Suggested questions",
  },
  "guide.badInput": {
    vi: "Câu hỏi không hợp lệ: vui lòng nhập từ 1 đến 500 ký tự.",
    en: "Invalid question: please enter between 1 and 500 characters.",
  },
  "guide.noSource": {
    vi: "Không tìm thấy nguồn cho thông tin này.",
    en: "No source found for this fact.",
  },
  "dock.label": {
    vi: "Khu vực điều khiển",
    en: "Controls",
  },
  "dock.guideTab": {
    vi: "Hỏi đáp",
    en: "Ask",
  },
  "panel.collapse": {
    vi: "Thu gọn",
    en: "Collapse",
  },
  "interface.hide": {
    vi: "Thu gọn giao diện",
    en: "Hide interface",
  },
  "interface.show": {
    vi: "Hiện giao diện",
    en: "Show interface",
  },
};

export function t(key: StringKey, lang: Lang): string {
  return STRINGS[key][lang];
}
