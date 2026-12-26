# Mmuncii: social services and children in placement

## What it is

The Ministry of Labour's lists of licensed social services, reduced to counts and places per UAT, and two tables of its statistical
bulletin per county.

## Sources

- `mmuncii-social-services` - Ministry of Labour via data.gov.ro, package `servicii-sociale-acreditate-in-baza-legii-nr-19-2012` - OGL-ROU-1.0
  (commercial use allowed). Two lists: 11 January 2023, 11 December 2023 ("XML Spreadsheet 2003", read by `Core/Formats/ExcelXmlReader`).
- `mmuncii-bulletin` - the same publisher, package `asistenta-si-incluziune-sociala`, yearly workbooks 2014-2025 - OGL-ROU-1.0.

## Builds

`ro-social-services-uat` (`SocialServicesBuilder`): services per kind (by the code of HG 867/2015), private ones, places in homes for
older people and for adults with disabilities.
`ro-social-services-county` (`SocialServicesCountyBuilder`): the same per county at each year's end since 2017, by the people helped.
`ro-children-in-placement-county` (`ChildrenInPlacementBuilder`): children in placement for whom the allowance is paid. No direction, no disability split.
`LabourBulletin` finds a table by its title: table numbers change every year.

## Known source defects

- mmuncii.gov.ro has a newer list and answers 403 to automated requests: not read. The lists on data.gov.ro are of 2023.
- Services for victims of violence and trafficking have no address on the list (some no SIRUTA code): county and country only, never a UAT.
- Providers' names, fiscal codes, services' names and addresses only tell repeated lines apart; never published, logged or reported.
- SIRUTA code "0" on some lines: the locality's name is used. A few codes name another municipality than the locality (reported, the code is used).
- Capacity is free text ("12 (16 excepţie)", "10/12", "8/zi"): only homes for older people and adults with disabilities are added up; an
  unclear one flags the sum `at_least`. Children's services mix homes with foster care, so their places are not shown.
- Bulletin: in 2022 the total of children is not the sum of its parts in 22 counties and the country (withheld); the title of the 2021 table
  says 2020 (its values are 2021's); groups of 2020 do not add up in Bucharest; 2022 and 2023 have no groups; the edition of 2013 is on the
  ministry's own site (403). Cells can carry comments with a person's name: `ExcelXmlReader` never reads comments.
- copii.gov.ro (ANPDCA: all children in care, children with parents abroad) answers 403 to automated requests: not read.

## Adding to it

New lists and new yearly bulletins are read by themselves. The bulletin has 40 more tables (benefits, heating aid, services). Other kinds: `SocialServicesBuilder.Kinds`.
