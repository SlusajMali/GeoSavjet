import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import "./map/worker";
import { loadAdvisory, loadBoundaries } from "./data/extras";
import { browserSource, loadIndex } from "./data/suitability";
import { renderCrops } from "./ui/crops";
import { createCurtain } from "./ui/curtain";
import { $, h, reveal, wait } from "./ui/dom";
import { initMunicipalityPicker } from "./ui/municipality";
import { createResultView, type Mode } from "./ui/result";
import { initSky } from "./ui/sky";

initSky($("#sky") as HTMLCanvasElement);

const choice: { cropId: string | null; slug: string | null } = { cropId: null, slug: null };

async function boot() {
  const source = browserSource();
  const [index, boundaries, advisory] = await Promise.all([loadIndex(source), loadBoundaries(), loadAdvisory()]);
  const curtain = createCurtain();

  const picker = initMunicipalityPicker(boundaries, (slug) => {
    choice.slug = slug;
    reveal("mode");
  });

  const result = createResultView({
    source, index, boundaries, advisory,
    onChangeMunicipality: (slug) => { choice.slug = slug; void search("areas"); },
  });

  renderCrops(index.crops, (cropId) => {
    choice.cropId = cropId;
    reveal("municipality");
    setTimeout(() => picker.refit(), 50);
  });

  // arriving from the landing page with ?kultura=<id>: preselect that crop and move on to the municipality step
  const wanted = new URLSearchParams(location.search).get("kultura");
  if (wanted) {
    const tile = document.querySelector<HTMLButtonElement>(`.crop-tile[data-crop="${CSS.escape(wanted)}"]`);
    if (tile) setTimeout(() => tile.click(), 200);
  }

  async function search(mode: Mode) {
    if (!choice.cropId || !choice.slug) return;
    await curtain.close();
    try {
      const minimum = wait(1300); // long enough to read, short enough not to annoy
      await Promise.race([
        result.show(choice.cropId, choice.slug, mode, curtain.setProgress),
        wait(30_000).then(() => { throw new Error("Učitavanje traje predugo"); }),
      ]);
      await minimum;
      $("#result").scrollIntoView({ behavior: "auto", block: "start" });
    } catch (error) {
      console.error(error);
      $("#result-summary").textContent = "Nešto nije u redu s učitavanjem podataka. Pokušajte ponovo.";
      $("#result").hidden = false;
    } finally {
      await curtain.open();
    }
  }

  document.querySelectorAll<HTMLButtonElement>(".mode-card").forEach((card) =>
    card.addEventListener("click", () => void search(card.dataset.mode as Mode)),
  );
}

boot().catch((error) => {
  console.error(error);
  $("#crops").prepend(h("p", { text: "Podaci se nisu učitali. Osvježite stranicu ili pokušajte kasnije." }));
});
