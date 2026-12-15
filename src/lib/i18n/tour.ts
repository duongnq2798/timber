import type { Lang } from "@/lib/data/schema";
import type { TourStopId } from "@/lib/tour";

export type TourCopy = {
  button: string;
  exit: string;
  next: string;
  previous: string;
  pause: string;
  play: string;
  skip: string;
  counter: (index: number, total: number) => string;
  askGuide: string;
  stops: Record<TourStopId, { title: string; caption: string }>;
};

/**
 * Tour strings. Captions are kept to at most two lines at the panel width and
 * every claim is carried by the stop's cited fact ids.
 */
export const TOUR_COPY: Record<Lang, TourCopy> = {
  vi: {
    button: "Tham quan",
    exit: "Thoát",
    next: "Tiếp",
    previous: "Trước",
    pause: "Tạm dừng",
    play: "Tiếp tục",
    skip: "Bỏ qua",
    counter: (index, total) => `${index} / ${total}`,
    askGuide: "Hỏi hướng dẫn viên",
    stops: {
      arrival: {
        title: "Đêm rằm",
        caption: "Chùa Một Cột trên hồ Linh Chiểu, dưới trăng rằm.",
      },
      legend: {
        title: "Truyền thuyết",
        caption:
          "Vua Lý Thái Tông mơ thấy Quan Âm trên đài sen; nhà sư Thiền Tuệ khuyên dựng cột đá giữa hồ.",
      },
      founding: {
        title: "1049 · Diên Hựu",
        caption:
          "Năm 1049, vua Lý Thái Tông dựng chùa Diên Hựu. Hình dáng gốc không được ghi chép; mô hình là bản dựng lại 1955.",
      },
      pillar: {
        title: "Một cột",
        caption:
          "Cột đá đường kính 1,2 m, cao 4 m trên mặt nước, ghép từ hai khối trông như một.",
      },
      joinery: {
        title: "Kết cấu",
        caption:
          "Tám cánh gỗ như đóa sen hé nở đỡ khung sàn; tám cột nâng mái bốn dốc.",
      },
      destroyed: {
        title: "1954 · Bị phá hủy",
        caption:
          "Đêm 11/9/1954, mìn phá hủy mọi thứ trên sàn; cột đá còn lại. Ai đặt thuốc nổ vẫn còn tranh cãi.",
      },
      rebuilt: {
        title: "1955 · Dựng lại",
        caption:
          "Kiến trúc sư Nguyễn Bá Lăng chủ trì dựng lại theo thiết kế thời Nguyễn.",
      },
      today: {
        title: "Hôm nay",
        caption: "Chùa Một Cột hôm nay — biểu tượng của Hà Nội.",
      },
    },
  },
  en: {
    button: "Take the tour",
    exit: "Exit",
    next: "Next",
    previous: "Back",
    pause: "Pause",
    play: "Resume",
    skip: "Skip",
    counter: (index, total) => `${index} / ${total}`,
    askGuide: "Ask the guide",
    stops: {
      arrival: {
        title: "Full-moon night",
        caption: "Chùa Một Cột above Linh Chiểu pond, under a full moon.",
      },
      legend: {
        title: "The legend",
        caption:
          "King Lý Thái Tông dreamed of Quan Âm on a lotus throne; the monk Thiền Tuệ advised a stone pillar in a pond.",
      },
      founding: {
        title: "1049 · Diên Hựu",
        caption:
          "In 1049 King Lý Thái Tông founded Diên Hựu. Its original form is undocumented; the model is the 1955 rebuild.",
      },
      pillar: {
        title: "One pillar",
        caption:
          "The stone pillar is 1.2 m across and 4 m above the water, two blocks joined to look like one.",
      },
      joinery: {
        title: "Joinery",
        caption:
          "Eight wooden petals like a half-open lotus carry the floor frame; eight columns raise the four-slope roof.",
      },
      destroyed: {
        title: "1954 · Destroyed",
        caption:
          "On 11 September 1954 mines destroyed everything above the floor; the stone pillar survived. Who set the charges is disputed.",
      },
      rebuilt: {
        title: "1955 · Rebuilt",
        caption:
          "Architect Nguyễn Bá Lăng supervised the rebuild to the Nguyễn-era design.",
      },
      today: {
        title: "Today",
        caption: "Chùa Một Cột today — a symbol of Hà Nội.",
      },
    },
  },
};

export function tourCopy(lang: Lang): TourCopy {
  return TOUR_COPY[lang];
}
