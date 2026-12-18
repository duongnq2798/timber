import type { Bilingual, Lang } from "@/lib/data/schema";
import { t } from "@/lib/i18n/strings";
import { ACTIVE_MONUMENT } from "@/lib/monument";

export type MonumentInfoCopy = {
  title: Bilingual;
  intro: Bilingual;
};

/** The "Thông tin" sheet copy per monument; Wave 2 adds new monuments here. */
export const MONUMENT_INFO_COPY: Readonly<Record<string, MonumentInfoCopy>> = {
  "chua-mot-cot": {
    title: { vi: "Chùa Một Cột", en: "One Pillar Pagoda" },
    intro: {
      vi: "Chùa Một Cột (Liên Hoa Đài) là ngôi chùa gỗ trên một cột đá giữa hồ Linh Chiểu, biểu tượng của Hà Nội. Công trình hiện nay là bản dựng lại năm 1955 theo thiết kế thời Nguyễn.",
      en: "The One Pillar Pagoda (Liên Hoa Đài) is a wooden shrine on a single stone pillar in Linh Chiểu Pond, a symbol of Hà Nội. The present building is the 1955 rebuild in the Nguyễn-era design.",
    },
  },
  "khue-van-cac": {
    title: { vi: "Khuê Văn Các", en: "Khue Van Cac" },
    intro: {
      vi: "Khuê Văn Các là gác văn vuông tám mái tại Văn Miếu – Quốc Tử Giám, Hà Nội, dựng năm 1805 thời Nguyễn. Bốn cửa tròn tia mặt trời trên tầng gác là biểu tượng của văn học Việt Nam.",
      en: "Khue Van Cac is a square eight-roof pavilion at the Temple of Literature in Hà Nội, built in 1805 under the Nguyễn dynasty. Its four round sun-ray windows are a symbol of Vietnamese literature.",
    },
  },
  "thap-rua": {
    title: { vi: "Tháp Rùa", en: "Turtle Tower" },
    intro: {
      vi: "Tháp Rùa được dựng năm 1886 trên Gò Rùa giữa hồ Hoàn Kiếm, kết hợp hai tầng dưới vòm nhọn Gothic kiểu Pháp thuộc địa với mái cong đầu đao truyền thống Việt Nam và điện thờ \"龜山塔\" (Quy Sơn Tháp) ở tầng trên.",
      en: "Turtle Tower was built in 1886 on Turtle Islet in Hoàn Kiếm Lake, blending French colonial Gothic pointed-arch arcades on its two lower storeys with a traditional Vietnamese double-curved đầu đao roof and the \"龜山塔\" (Quy Sơn Tháp) sanctuary above.",
    },
  },
};

/** Bilingual title and intro for a monument's "Thông tin" sheet. */
export function getMonumentInfo(
  monumentId: string,
  lang: Lang,
): { title: string; intro: string } {
  if (monumentId === ACTIVE_MONUMENT.id) {
    return { title: t("info.title", lang), intro: t("info.intro", lang) };
  }
  const copy = MONUMENT_INFO_COPY[monumentId];
  if (copy === undefined) {
    return { title: "", intro: "" };
  }
  return {
    title: copy.title[lang].normalize("NFC"),
    intro: copy.intro[lang].normalize("NFC"),
  };
}
