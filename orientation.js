// DA Pam 670-1, 26 January 2021. Reference directions are garment-local.
export const serviceStripeDegrees = 30;
export function orientationFor(item, variant) {
  if (!variant.endsWith("A") || item.part !== "Coat") return null;
  if (/^metal-(o[1-3]|w[1-5])$/.test(item.key))
    return {text: "Bar runs parallel to shoulder seam", paragraph: "21–6a(4–11)"};
  if (/^metal-o[45]$/.test(item.key))
    return {text: "Point leaf stem toward outer shoulder seam", paragraph: "21–6a(2–3)"};
  if (item.key === "service-stripes") return {text: serviceStripeDegrees + "° rise from front seam to back", paragraph: "21–28c(2)"};
  if (item.key === "overseas-bars") return {text: "Align with the sleeve hem", paragraph: "21–29d"};
  const officer = item.key.endsWith("-officer");
  if (item.title === "Branch Insignia") return {
    text: officer ? "Follow the inner lapel edge through the U.S. insignia center" : "Follow the inner lapel edge through the notch",
    paragraph: officer ? "21–13b(1)" : "21–13b(2)"
  };
  if (item.key.startsWith("u-s-letters")) return {
    text: officer ? "Follow the inner lapel edge through the notch" : "Align with the inner lapel edge",
    paragraph: officer ? "21–4a(2)(c)" : "21–4b(2)(c)"
  };
  return null;
}
