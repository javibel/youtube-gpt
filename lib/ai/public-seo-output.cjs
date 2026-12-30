'use strict';
const { validateData } = require('../../contracts/ai/v1/core.cjs');

const string = Object.freeze({ type: 'string', minLength: 1 });
const bilingual = Object.freeze({ es: string, en: string });
const publicSeoSchema = Object.freeze({
  type: 'object', required: Object.freeze(['es', 'en']), properties: bilingual, additionalProperties: true,
});
const publicThumbnailSchema = Object.freeze({
  type: 'object', required: Object.freeze(['es', 'en', 'rating']),
  properties: Object.freeze({ ...bilingual, rating: Object.freeze({ type: 'string', enum: Object.freeze(['good', 'needs_improvement']) }) }),
  additionalProperties: false,
});

function parseModelJson(text) {
  return JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim());
}

function parsePublicSeoJson(text, schema) {
  return validateData(schema, parseModelJson(text));
}

const titleTrialVersion = 'public.title-trial-v1';
module.exports = { publicSeoSchema, publicThumbnailSchema, parseModelJson, parsePublicSeoJson, titleTrialVersion };
