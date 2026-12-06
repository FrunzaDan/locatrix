import { CorrelationTheme } from '../../../core/config/country-content.constants';

/** The name of each theme of the correlation examples, in the build's language (analytics wave). */
export const CORRELATION_THEME_LABELS: Readonly<Record<CorrelationTheme, string>> = {
  people: $localize`:Theme of correlation examples, population, age, migration@@templates.theme.people:People`,
  health: $localize`:Theme of correlation examples@@templates.theme.health:Health`,
  education: $localize`:Theme of correlation examples@@templates.theme.education:Education`,
  economy: $localize`:Theme of correlation examples, jobs and incomes@@templates.theme.economy:Economy and jobs`,
  'public-money': $localize`:Theme of correlation examples, budgets and EU funds@@templates.theme.publicMoney:Public money`,
  'housing-environment': $localize`:Theme of correlation examples@@templates.theme.housingEnvironment:Housing and environment`,
  'safety-justice': $localize`:Theme of correlation examples, crime and courts@@templates.theme.safetyJustice:Safety and justice`,
  civic: $localize`:Theme of correlation examples, elections and turnout@@templates.theme.civic:Elections`,
  'two-sources': $localize`:Theme of correlation examples that compare two sources counting the same thing@@templates.theme.twoSources:Two sources`,
  'hard-questions': $localize`:Theme of correlation examples that ask pointed questions about money, need and fairness@@templates.theme.hardQuestions:Hard questions`,
};

/** "Other": the label of examples without a theme. */
export const OTHER_THEME_LABEL = $localize`:Theme of correlation examples that have none of the named themes@@templates.theme.other:Other`;
