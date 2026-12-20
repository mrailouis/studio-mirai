import type { PlanOutput } from "../../packages/core/plan";
export const samplePlan: PlanOutput = {
  title: "Rain on the Roof",
  synopsis: "Aoi waits on the school roof for someone who never comes.",
  beats: [
    {
      part: "ki",
      summary: "Aoi climbs to the roof in the rain.",
      firstPage: 1,
      lastPage: 1,
    },
    { part: "ten", summary: "The door opens.", firstPage: 2, lastPage: 2 },
  ],
  pages: [
    {
      number: 1,
      purpose: "Set the mood",
      panels: [
        {
          size: "large",
          camera: "establishing",
          angle: "high",
          characters: [],
          action: "A school roof in heavy rain at dusk.",
          dialogue: [],
          sfx: ["ザーッ"],
        },
        {
          size: "medium",
          camera: "mid",
          angle: "eye",
          characters: ["Aoi"],
          action: "Aoi holds an umbrella at the railing.",
          dialogue: [{ speaker: "Aoi", text: "Late again." }],
          sfx: [],
        },
      ],
    },
    {
      number: 2,
      purpose: "The reveal",
      panels: [
        {
          size: "splash",
          camera: "close",
          angle: "low",
          characters: ["Aoi"],
          action: "Aoi turns as the door bangs open.",
          dialogue: [],
          sfx: ["バン"],
        },
      ],
    },
  ],
};
