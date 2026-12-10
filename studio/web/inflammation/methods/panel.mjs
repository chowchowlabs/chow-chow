export const comparisonPanel = `
    <section class="toolbar" aria-label="Comparison settings">
      <div>
        <div class="mode-switch" role="group" aria-label="Data source">
          <button type="button" data-mode="demo" aria-pressed="true">Sample weeks</button>
          <button type="button" data-mode="own" aria-pressed="false">Your scores</button>
        </div>
        <p id="data-note" class="support">Illustrative values for six weeks.</p>
      </div>
      <label class="week-field" for="week">Viewing week
        <select id="week"></select>
      </label>
    </section>
    <details id="entry-panel" class="panel entry-panel" hidden>
      <summary>Enter scores for <span id="entry-week"></span></summary>
      <p>Enter the published score’s percentile from a consistent reference population. For AIDI-20 and MEDAS, enter the original percentile. The comparison reverses it automatically. Processing shares use percent of total calories.</p>
      <div id="score-fields" class="score-fields"></div>
      <p id="entry-status" class="support" role="status"></p>
    </details>
    <section class="panel trend" aria-label="Method comparison">
      <div class="view-controls">
        <label class="method-field" for="score-method">Method
          <select id="score-method"></select>
        </label>
        <div class="mode-switch" role="group" aria-label="View">
          <button type="button" data-view="graph" aria-pressed="true">Graph</button>
          <button type="button" data-view="hierarchy" aria-pressed="false">Hierarchy</button>
        </div>
      </div>
      <div class="panel-heading score-heading">
        <div><h2 id="view-title">Trends by week</h2><p id="view-unit" class="support"></p></div>
        <p id="method-score" class="method-score" aria-live="polite"></p>
      </div>
      <div id="graph-view">
        <div class="plot"><canvas id="trend-chart" role="img" aria-label="Weekly trends. The exact values are in the table below." aria-describedby="trend-caption"></canvas></div>
        <p id="trend-caption" class="support"></p>
        <details class="chart-table"><summary>View chart values</summary><div id="trend-table" class="table-scroll"></div></details>
      </div>
      <div id="hierarchy-view" hidden></div>
      <details id="ensemble-settings">
        <summary>Ensemble settings</summary>
        <label class="preset" for="preset">Preset
          <select id="preset"></select>
        </label>
        <details id="weight-panel">
          <summary>Adjust weights</summary>
          <div id="weight-fields"></div>
        </details>
        <p class="support">Illustrative weights. The ensemble still needs biomarker validation.</p>
      </details>
    </section>
    <details class="method-breakdown">
      <summary>Individual method scores</summary>
      <section class="panel method-panel" aria-labelledby="diet-title">
        <div class="panel-heading"><div><h2 id="diet-title">Dietary methods</h2><p class="support">Higher values indicate more pro-inflammatory patterns or lower Mediterranean diet adherence, depending on the method.</p></div></div>
        <div id="diet-values" class="method-grid"></div>
      </section>
      <section class="panel method-panel" aria-labelledby="processing-title">
        <div class="panel-heading"><div><h2 id="processing-title">Food processing</h2><p class="support">Share of total calories classified by each system.</p></div></div>
        <div id="processing-values" class="method-grid"></div>
        <p id="nova-rank" class="support"></p>
      </section>
    </details>
    <details class="panel evidence">
      <summary>Method notes and sources</summary>
      <div id="method-notes" class="method-notes"></div>
      <p><strong>Meal-level FII.</strong> Nourish’s Food Explorer compares the composition of a meal at equal weight against a USDA catalog. <a href="/inflammation/">Open meal-level FII</a></p>
      <p><strong>Ensemble research.</strong> Tabung and colleagues studied a composite of DII and EDIP ranks. That study motivates one preset here. <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5525108/">Read the composite index study</a></p>
    </details>
`;
