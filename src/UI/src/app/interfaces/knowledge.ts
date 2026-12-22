/**
 * The country's knowledge (ADR-0100), `knowledge/<CC>.json`: what its indicators measure, how they belong together and
 * the questions about a place that chain them. Names and relations only: values come from the place files, coefficients
 * from `links.json`. The published shapes are the generated contract (ADR-0033); the catalog says where the file is
 * (`CountryInfo.knowledge`).
 */
export type {
  KnowledgeArtifact,
  KnowledgeConcept,
  KnowledgeRelation,
  KnowledgeRelationGroup,
  KnowledgeTheme,
  KnowledgeThemeStep,
} from './generated/artifacts';
