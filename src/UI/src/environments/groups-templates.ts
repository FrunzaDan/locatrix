import { GroupsTemplate } from '../app/constants/country-content.constants';

/**
 * Romania's examples for the Analytics "Groups" tab (wave 19, agent G), by published dataset and indicator id. Ask and
 * point (ADR-0048 amendment of 2026-12-06): a title may be pointed, but no text states a result; the medians, spreads
 * and overlaps come from the data on screen. Checked on the published data (n per group) when written; an example whose
 * indicator, period or level is not in the catalog is not shown.
 */
export const ROMANIA_GROUPS_TEMPLATES: readonly GroupsTemplate[] = [
  {
    id: 'pndl-by-mayor-party',
    title: $localize`:Title of a Groups example@@groups.templates.pndlParty.title:Does government money follow the mayor's party?`,
    question: $localize`:Question of a Groups example@@groups.templates.pndlParty.question:Did municipalities whose mayor was elected in 2016 for one party get more PNDL II money per inhabitant in 2018 than those of another party?`,
    indicator: {
      ref: { datasetId: 'ro-pndl-allocations', indicatorId: 'pndl2_allocated' },
      period: '2018-10',
    },
    level: 'lau',
    by: { ref: { datasetId: 'ro-mayor-party', indicatorId: 'mayor_party' }, period: '2016' },
    perInhabitant: true,
    within: true,
    lookFor: $localize`:What to look for in a Groups example@@groups.templates.pndlParty.lookFor:How much each party's box overlaps the largest group's; then, in the size bands, whether the medians still differ among municipalities of similar population.`,
    caveats: [
      $localize`:Caveat of a Groups example@@groups.templates.pndlParty.caveat1:The 2018 lists allocate money over several years; they are not payments.`,
      $localize`:Caveat of a Groups example@@groups.templates.pndlParty.caveat2:A mayor may have changed party after the 2016 election; the party is the one the mayor was elected for.`,
    ],
  },
  {
    id: 'saligny-by-mayor-party',
    title: $localize`:Title of a Groups example@@groups.templates.salignyParty.title:Saligny money and the mayor's party`,
    question: $localize`:Question of a Groups example@@groups.templates.salignyParty.question:Did municipalities whose mayor was elected in 2020 for one party get more Anghel Saligny money per inhabitant in 2022 than those of another party?`,
    indicator: {
      ref: { datasetId: 'ro-saligny-allocations', indicatorId: 'saligny_allocated' },
      period: '2022-11',
    },
    level: 'lau',
    by: { ref: { datasetId: 'ro-mayor-party', indicatorId: 'mayor_party' }, period: '2020' },
    perInhabitant: true,
    within: true,
    lookFor: $localize`:What to look for in a Groups example@@groups.templates.salignyParty.lookFor:The spread inside each party's group against the gap between the medians, and whether that gap holds inside each size band.`,
    caveats: [
      $localize`:Caveat of a Groups example@@groups.templates.salignyParty.caveat1:The 2022 lists allocate money for the whole programme; they are not payments.`,
    ],
  },
  {
    id: 'saligny-by-size',
    title: $localize`:Title of a Groups example@@groups.templates.salignySize.title:Does Saligny money go to the smallest places?`,
    question: $localize`:Question of a Groups example@@groups.templates.salignySize.question:How does the Anghel Saligny money allocated per inhabitant compare between the smallest and the largest municipalities?`,
    indicator: {
      ref: { datasetId: 'ro-saligny-allocations', indicatorId: 'saligny_allocated' },
      period: '2022-11',
    },
    level: 'lau',
    by: 'size',
    perInhabitant: true,
    lookFor: $localize`:What to look for in a Groups example@@groups.templates.salignySize.lookFor:Whether the boxes move from one size band to the next, and how wide each band's spread is.`,
    caveats: [
      $localize`:Caveat of a Groups example@@groups.templates.salignySize.caveat1:The cost of a water or road project does not shrink with the number of people it serves, so money per inhabitant reflects size as well as need.`,
    ],
  },
  {
    id: 'turnout-urban-rural',
    title: $localize`:Title of a Groups example@@groups.templates.turnoutUrban.title:Do towns vote less than villages?`,
    question: $localize`:Question of a Groups example@@groups.templates.turnoutUrban.question:How does turnout at the 2024 local elections compare between towns and communes?`,
    indicator: {
      ref: { datasetId: 'ro-turnout-local', indicatorId: 'turnout' },
      period: '2024',
    },
    level: 'lau',
    by: 'urban',
    lookFor: $localize`:What to look for in a Groups example@@groups.templates.turnoutUrban.lookFor:Whether the two boxes overlap, and whether the gap stays among places of the same size.`,
    caveats: [
      $localize`:Caveat of a Groups example@@groups.templates.turnoutUrban.caveat1:The permanent electoral lists include people who live abroad, so places many people have left show a lower turnout.`,
    ],
  },
  {
    id: 'own-revenue-by-county',
    title: $localize`:Title of a Groups example@@groups.templates.ownRevenueCounty.title:How much do municipalities raise themselves, county by county?`,
    question: $localize`:Question of a Groups example@@groups.templates.ownRevenueCounty.question:How does the own revenue per inhabitant of municipalities in 2024 compare between counties?`,
    indicator: {
      ref: { datasetId: 'ro-local-budget-per-capita', indicatorId: 'own_revenue_per_capita' },
      period: '2024',
    },
    level: 'lau',
    by: 'region',
    lookFor: $localize`:What to look for in a Groups example@@groups.templates.ownRevenueCounty.lookFor:Counties whose box sits apart from the largest county's, and counties with a long tail of municipalities far above the rest.`,
    caveats: [
      $localize`:Caveat of a Groups example@@groups.templates.ownRevenueCounty.caveat1:Own revenue includes shares of the income tax, which follow where people are employed and registered.`,
    ],
  },
];
