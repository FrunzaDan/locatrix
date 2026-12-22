import { KnowledgeArtifact } from '../interfaces/knowledge';

/**
 * Testland's knowledge (ADR-0100) over the test catalogs' indicators (`TEST_LINK_DATASETS`, `placeDatasets`): two
 * concepts, one relation of each kind, one group of a kind this app does not know, and a theme of three steps.
 */
export const TEST_KNOWLEDGE: KnowledgeArtifact = {
  schemaVersion: 5,
  version: '20260101-abcdef12',
  countryCode: 'XX',
  concepts: [
    {
      id: 'people',
      name: { en: 'People' },
      description: { en: 'Who lives here.' },
      lead: ['xx-population/population'],
      indicators: ['xx-population/population'],
    },
    {
      id: 'doctors',
      name: { en: 'Doctors' },
      description: { en: 'Doctors who work here.' },
      lead: ['xx-doctors/doctors'],
      indicators: ['xx-doctors/doctors'],
    },
    {
      id: 'income',
      name: { en: 'Income' },
      description: { en: 'What people earn.' },
      lead: ['xx-gone/gone', 'xx-income/income'],
      indicators: ['xx-gone/gone', 'xx-income/income'],
    },
  ],
  relations: [
    {
      kind: 'made-from',
      relations: [{ from: 'xx-income/income', to: 'xx-doctors/doctors' }],
    },
    {
      kind: 'divided-by',
      relations: [{ from: 'xx-income/income', to: 'xx-population/population' }],
    },
    { kind: 'a-later-kind', relations: [{ from: 'xx-income/income', to: 'xx-schools/schools' }] },
  ],
  themes: [
    {
      id: 'health',
      icon: 'school',
      title: { en: 'Health' },
      question: { en: 'What is care like here?' },
      steps: [
        { concept: 'people', ask: { en: 'How many people live here?' } },
        { concept: 'doctors', ask: { en: 'How many doctors are there?' } },
        { concept: 'income', ask: { en: 'What do people earn?' } },
      ],
    },
  ],
};
