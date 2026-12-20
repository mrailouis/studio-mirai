import i18n from "i18next";
import ICU from "i18next-icu";
const catalogs = import.meta.glob<Record<string, string>>("./locales/*.json", {
  eager: true,
  import: "default",
});
const resources = Object.fromEntries(
  Object.entries(catalogs).map(([path, translation]) => [
    path.split("/").pop()!.split(".")[0],
    { translation },
  ]),
);
export const locales = Object.keys(resources).sort();
i18n
  .use(ICU)
  .init({ resources, lng: "en", fallbackLng: "en", initAsync: false });
export default i18n;
