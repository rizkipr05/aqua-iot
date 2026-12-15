/**
 * Aqua Guardian - Aquaculture SOP & Benchmark Standards Controller
 */

const GuideView = {
  render(state) {
    const container = document.getElementById('guideCardsStack');
    if (!container || !state.guidelines) return;

    let html = '';
    state.guidelines.forEach(guide => {
      const paramMeta = state.parameters && state.parameters[guide.paramKey];
      const icon = paramMeta ? Icons[paramMeta.iconKey] : Icons.guide;
      const targetText = paramMeta ? paramMeta.optimalText : guide.badge;

      let listHtml = '';
      (guide.details || []).forEach(item => {
        listHtml += `<li>${item}</li>`;
      });

      html += `
        <div class="sop-article-card">
          <div>
            <div class="sop-card-header">
              <div class="sop-title-wrap">
                <div class="sop-icon-box">
                  ${icon}
                </div>
                <div class="sop-heading-group">
                  <h4>${guide.title}</h4>
                  <p class="sop-summary-sub">${guide.summary}</p>
                </div>
              </div>
              <span class="sni-badge">${guide.badge}</span>
            </div>

            <div class="sop-range-meter-box">
              <span class="sop-range-label">Aquarium Target Benchmark</span>
              <span class="sop-range-value">${targetText}</span>
            </div>

            <ul class="sop-bullet-points">
              ${listHtml}
            </ul>
          </div>

          <div class="sop-action-highlight">
            <div class="sop-action-title">
              ${Icons.check} Standard Operating Procedure (SOP)
            </div>
            <div class="sop-action-body">${guide.sop}</div>
          </div>
        </div>
      `;
    });

    Utils.setHTML(container, html);
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = GuideView;
}
