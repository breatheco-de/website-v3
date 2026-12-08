import { describe, expect, it } from "vitest";
import {
  isEmptyPromotionView,
  normalizeCallToActionForPromotion,
  softReadPromotionUrl,
} from "./blog-cta-promotion";

describe("softReadPromotionUrl", () => {
  it("prefers success.url", () => {
    expect(
      softReadPromotionUrl(
        { success: { url: "/en/interactive-exercise/python-beginner-exercises" } },
        "en",
      ),
    ).toBe("/en/interactive-exercise/python-beginner-exercises");
  });

  it("uses career-programs when program is set", () => {
    expect(softReadPromotionUrl({ program: "ai-engineering" }, "en")).toBe(
      "/en/career-programs/ai-engineering",
    );
    expect(softReadPromotionUrl({ program: "ai-flex" }, "es")).toBe(
      "/es/programas-de-carrera/ai-flex",
    );
  });

  it("maps student_application to apply", () => {
    expect(softReadPromotionUrl({ conversion_name: "student_application" }, "en")).toBe(
      "/en/apply",
    );
    expect(softReadPromotionUrl({ conversion_name: "student_application" }, "es")).toBe(
      "/es/aplica",
    );
  });

  it("falls back to program comparison", () => {
    expect(softReadPromotionUrl({ conversion_name: "request_more_info" }, "en")).toBe(
      "/en/program-comparison",
    );
    expect(softReadPromotionUrl({}, "es")).toBe("/es/comparar-programas");
  });
});

describe("normalizeCallToActionForPromotion", () => {
  it("passes through promotion-shaped buttons", () => {
    const view = normalizeCallToActionForPromotion(
      {
        title: "Try it",
        cta_buttons: [{ text: "Start", url: "/en/interactive-exercise/x", variant: "primary" }],
      },
      "en",
    );
    expect(view?.soft_read).toBeUndefined();
    expect(view?.cta_buttons).toEqual([
      {
        text: "Start",
        url: "/en/interactive-exercise/x",
        variant: "primary",
        button_variant: "primary",
      },
    ]);
  });

  it("soft-reads form-shaped request_more_info with program", () => {
    const view = normalizeCallToActionForPromotion(
      {
        title: "Want to build AI apps?",
        subtitle: "Get program details",
        conversion_name: "request_more_info",
        program: "ai-engineering",
        submit_label: "Send me the details",
      },
      "en",
    );
    expect(view?.soft_read).toBe(true);
    expect(view?.title).toBe("Want to build AI apps?");
    expect(view?.cta_buttons[0]).toEqual({
      text: "Send me the details",
      url: "/en/career-programs/ai-engineering",
      variant: "primary",
      button_variant: "primary",
    });
  });

  it("reports empty when nothing to show", () => {
    expect(isEmptyPromotionView(normalizeCallToActionForPromotion({}, "en"))).toBe(true);
    expect(
      isEmptyPromotionView(
        normalizeCallToActionForPromotion({ title: "Hi", cta_buttons: [{ text: "Go", url: "/" }] }, "en"),
      ),
    ).toBe(false);
  });
});
