// © 2019 Google LLC.  All rights reserved.
//
// This software is subject to the Google Cloud Terms of Service, as
// modified by the "General Software Terms" of the Google Cloud Service Specific Terms, available at: https://cloud.google.com/terms/service-terms.

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value) {
  if (value == null) {
    return '';
  }
  return String(value).replace(/[&<>"']/g, char => HTML_ESCAPE_MAP[char]);
}

function formatTooltipHtml(d, data) {
  const datum = (data && data.data) || (d && d.data) || {};
  const label = escapeHtml(datum.label);
  const rendered = escapeHtml(datum.rendered);
  const valueSpan = "<span style='color:orangered'>" + rendered + '</span>';
  return label ? label + ': ' + valueSpan : valueSpan;
}

module.exports = {
  escapeHtml,
  formatTooltipHtml,
};
