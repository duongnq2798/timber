import type { Bilingual, Lang } from "@/lib/data/schema";

export type StringKey =
  | "app.subtitle"
  | "lang.switch"
  | "webgl.unavailable"
  | "mode.label"
  | "mode.overview"
  | "mode.build"
  | "mode.explode"
  | "parts.label"
  | "parts.close"
  | "parts.closeLabel"
  | "info.label"
  | "info.title"
  | "info.intro"
  | "info.blueprint"
  | "info.blueprint.open"
  | "info.blueprint.download"
  | "info.close"
  | "inspector.close"
  | "inspector.role"
  | "inspector.params"
  | "shading.label"
  | "shading.material"
  | "shading.provenance"
  | "provenance.legend"
  | "provenance.sourced"
  | "provenance.partial"
  | "provenance.estimated"
  | "epistemic.legend"
  | "epistemic.observed_geometry"
  | "epistemic.architectural_inference"
  | "epistemic.ai_detail"
  | "inspector.epistemic"
  | "inspector.epistemic.confidence"
  | "inspector.epistemic.evidence"
  | "inspector.epistemic.matrix"
  | "inspector.visualProof"
  | "param.sourced"
  | "param.estimated"
  | "param.note"
  | "build.controls"
  | "build.play"
  | "build.pause"
  | "build.replay"
  | "build.speed"
  | "build.scrub"
  | "explode.controls"
  | "explode.scrub"
  | "finish.label"
  | "finish.wooden"
  | "finish.materials"
  | "finish.heritage"
  | "camera.presets"
  | "camera.preset.hero"
  | "camera.preset.roof"
  | "camera.preset.struts"
  | "camera.preset.pillar"
  | "monument.switcher";

export const STRINGS: Record<StringKey, Bilingual> = {
  "app.subtitle": {
    vi: "One Pillar Pagoda, Hà Nội",
    en: "One Pillar Pagoda, Hà Nội",
  },
  "lang.switch": {
    vi: "Ngôn ngữ",
    en: "Language",
  },
  "webgl.unavailable": {
    vi: "Trình duyệt của bạn không hỗ trợ WebGL nên không thể hiển thị cảnh 3D.",
    en: "Your browser does not support WebGL, so the 3D scene cannot be shown.",
  },
  "mode.label": {
    vi: "Chế độ xem",
    en: "View mode",
  },
  "mode.overview": {
    vi: "Xem",
    en: "View",
  },
  "mode.build": {
    vi: "Dựng",
    en: "Build",
  },
  "mode.explode": {
    vi: "Tách kết cấu",
    en: "Explode",
  },
  "parts.label": {
    vi: "Bộ phận",
    en: "Parts",
  },
  "parts.close": {
    vi: "Đóng",
    en: "Close",
  },
  "parts.closeLabel": {
    vi: "Đóng danh sách bộ phận",
    en: "Close parts list",
  },
  "info.label": {
    vi: "Thông tin",
    en: "About",
  },
  "info.title": {
    vi: "Chùa Một Cột",
    en: "One Pillar Pagoda",
  },
  "info.intro": {
    vi: "Chùa Một Cột (Liên Hoa Đài) là ngôi chùa gỗ trên một cột đá giữa hồ Linh Chiểu, biểu tượng của Hà Nội. Công trình hiện nay là bản dựng lại năm 1955 theo thiết kế thời Nguyễn.",
    en: "The One Pillar Pagoda (Liên Hoa Đài) is a wooden shrine on a single stone pillar in Linh Chiểu Pond, a symbol of Hà Nội. The present building is the 1955 rebuild in the Nguyễn-era design.",
  },
  "info.blueprint": {
    vi: "Bản vẽ kỹ thuật (CAD Blueprint)",
    en: "Technical drawing (CAD Blueprint)",
  },
  "info.blueprint.open": {
    vi: "Mở .svg",
    en: "Open .svg",
  },
  "info.blueprint.download": {
    vi: "Tải .svg",
    en: "Download .svg",
  },
  "info.close": {
    vi: "Đóng",
    en: "Close",
  },
  "inspector.close": {
    vi: "Đóng",
    en: "Close",
  },
  "inspector.role": {
    vi: "Vai trò kết cấu",
    en: "Structural role",
  },
  "inspector.params": {
    vi: "Thông số",
    en: "Parameters",
  },
  "shading.label": {
    vi: "Cách hiển thị",
    en: "Display",
  },
  "shading.material": {
    vi: "Chất liệu",
    en: "Material",
  },
  "shading.provenance": {
    vi: "Nguồn dữ liệu",
    en: "Provenance",
  },
  "provenance.legend": {
    vi: "Chú giải nguồn dữ liệu",
    en: "Provenance legend",
  },
  "provenance.sourced": {
    vi: "Có nguồn",
    en: "Sourced",
  },
  "provenance.partial": {
    vi: "Một phần",
    en: "Partial",
  },
  "provenance.estimated": {
    vi: "Ước lượng",
    en: "Estimated",
  },
  "epistemic.legend": {
    vi: "Chú giải mức độ nhận thức",
    en: "Epistemic provenance",
  },
  "epistemic.observed_geometry": {
    vi: "Hình học quan trắc",
    en: "Observed Geometry",
  },
  "epistemic.architectural_inference": {
    vi: "Suy luận kiến trúc",
    en: "Architectural Inference",
  },
  "epistemic.ai_detail": {
    vi: "Chi tiết AI tổng hợp",
    en: "AI-Synthesized Detail",
  },
  "inspector.epistemic": {
    vi: "Paradata nhận thức",
    en: "Epistemic paradata",
  },
  "inspector.epistemic.confidence": {
    vi: "Độ tin cậy",
    en: "Confidence",
  },
  "inspector.epistemic.evidence": {
    vi: "Ảnh bằng chứng",
    en: "Evidence photos",
  },
  "inspector.epistemic.matrix": {
    vi: "Extended Matrix / CRMdig",
    en: "Extended Matrix / CRMdig",
  },
  "inspector.visualProof": {
    vi: "Tư liệu ảnh gốc đối chiếu",
    en: "Archival visual proof",
  },
  "param.sourced": {
    vi: "Có nguồn",
    en: "Sourced",
  },
  "param.estimated": {
    vi: "Ước lượng",
    en: "Estimated",
  },
  "param.note": {
    vi: "Ghi chú",
    en: "Note",
  },
  "build.controls": {
    vi: "Điều khiển dựng",
    en: "Build controls",
  },
  "build.play": {
    vi: "Chạy",
    en: "Play",
  },
  "build.pause": {
    vi: "Tạm dừng",
    en: "Pause",
  },
  "build.replay": {
    vi: "Dựng lại",
    en: "Replay",
  },
  "build.speed": {
    vi: "Tốc độ",
    en: "Speed",
  },
  "build.scrub": {
    vi: "Tiến trình dựng",
    en: "Build progress",
  },
  "explode.controls": {
    vi: "Điều khiển tách kết cấu",
    en: "Explode controls",
  },
  "explode.scrub": {
    vi: "Mức tách kết cấu",
    en: "Explode amount",
  },
  "finish.label": {
    vi: "Chất liệu",
    en: "Finish",
  },
  "finish.wooden": {
    vi: "Mộc bản",
    en: "Woodblock",
  },
  "finish.materials": {
    vi: "Vật liệu",
    en: "Materials",
  },
  "finish.heritage": {
    vi: "Hoàn thiện",
    en: "Finished",
  },
  "camera.presets": {
    vi: "Góc nhìn camera",
    en: "Camera views",
  },
  "camera.preset.hero": {
    vi: "1 Toàn cảnh",
    en: "1 Overview",
  },
  "camera.preset.roof": {
    vi: "2 Lưỡng long chầu nguyệt",
    en: "2 Ridge ornament",
  },
  "camera.preset.struts": {
    vi: "3 Cánh gỗ đỡ",
    en: "3 Wooden struts",
  },
  "camera.preset.pillar": {
    vi: "4 Cột đá",
    en: "4 Stone pillar",
  },
  "monument.switcher": {
    vi: "Chuyển công trình",
    en: "Switch monument",
  },
};

/** Unicode NFC normalisation for Vietnamese diacritics. */
export function nfc(text: string): string {
  return text.normalize("NFC");
}

export function t(key: StringKey, lang: Lang): string {
  return nfc(STRINGS[key][lang]);
}
