import { clockText } from '../timetable/timetable-clock';
import {
  COMMAND_WORDS,
  CommandAction,
  CommandName,
  CommandProblem,
  CommandWords,
} from './command-parser';
import { ANALYST_WORDS, AnalystWords } from './analyst-parser';
import { questionLine, questionProblemText } from './analyst-text';
import { coordinateText } from './coordinates';
import { dayLabel } from '../timetable/train-day/gods-eye-train-day.service';
import { reducedMotion } from '../../../shared/ui/motion';

/** After "Play the whole day": of what, and that it is not live. */
const TRAINS_DETAIL = $localize`:Detail of the command box line "Play the whole day"@@command.line.trainsDay:Scheduled trains, not live`;

/** The words of the command box's lines and messages (wave A, ADR-0073), in the build's language. */

export interface CommandLine {
  /** What picking the line does ("Turn on the layer Fires"). */
  readonly text: string;
  /** Muted detail after it (a place's county, an indicator's dataset, a command's use). */
  readonly detail: string;
  /** A line that cannot be run (a point outside the country's map). */
  readonly disabled: boolean;
}

/** How a command is typed, after its first word ("‹place or lat, lng›", "on|off"). */
function usage(
  command: CommandName,
  words: CommandWords,
  analyst: AnalystWords = ANALYST_WORDS,
): string {
  const onOff = `${words.on.shown[0]}|${words.off.shown[0]}`;
  const inWord = analyst.in.shown[0];
  const view = analyst.view.shown[0];
  switch (command) {
    case 'count':
      return $localize`:Command box help, what follows the count question; in and view are words of the question (in, view)@@analyst.usage.count:‹layer› [${inWord}:in: ‹place›|${inWord}:in: ${view}:view:] [year]`;
    case 'top':
    case 'bottom':
      return $localize`:Command box help, what follows the top and bottom questions; by is a word of the question (by)@@analyst.usage.rank:[N] [‹level›] ${analyst.by.shown[0]}:by: ‹indicator› [year]`;
    case 'value':
      return $localize`:Command box help, what follows the value question (the first word may be left out); of is a word of the question (of)@@analyst.usage.value:‹indicator› ${analyst.of.shown[0]}:of: ‹place› [year]`;
    case 'nearest':
      return $localize`:Command box help, what follows the nearest question; to and here are words of the question@@analyst.usage.nearest:‹layer› [${analyst.to.shown[0]}:to: ‹place›|${analyst.to.shown[0]}:to: ${analyst.view.shown.find((w) => w !== view && !w.includes(' ')) ?? view}:here:]`;
    case 'compare':
      return $localize`:Command box help, what follows the compare question; and and by are words of the question@@analyst.usage.compare:‹place› ${analyst.and.shown[0]}:and: ‹place› ${analyst.by.shown[0]}:by: ‹indicator› [year]`;
    case 'draw':
      return `${analyst.circle.shown[0]}|${analyst.polygon.shown[0]}`;
    case 'pins':
      return analyst.clear.shown[0];
    case 'go':
      return $localize`:Command box help, what follows the go command (place name or coordinates in decimal degrees)@@command.usage.go:‹place or lat, lng›`;
    case 'layer':
      return $localize`:Command box help, what follows the layer command; onOff is the on and off words@@command.usage.layer:‹layer› [${onOff}:onOff:]`;
    case 'colour':
      return $localize`:Command box help, what follows the colour by command@@command.usage.colour:‹indicator›`;
    case 'period':
      return $localize`:Command box help, what follows the period command@@command.usage.period:‹period›`;
    case 'live':
      return $localize`:Command box help, what follows the live command; onOff is the on and off words@@command.usage.live:[${onOff}:onOff:|‹layer›]`;
    case 'trains':
      return $localize`:Command box help, what follows the trains command; onOff is the on and off words; hh and mm are the hour and minutes of a time of day; day is the word for a whole day@@command.usage.trains:[${onOff}:onOff:|hh:mm|${words.day.shown[0]}:day:]`;
    case 'panel':
    case 'table':
      return `[${onOff}]`;
    default:
      return '';
  }
}

/** What a command does, for its line of the help. */
function does(command: CommandName): string {
  switch (command) {
    case 'go':
      return $localize`:Command box help, what the go command does@@command.does.go:Go to a place or a point`;
    case 'layer':
      return $localize`:Command box help, what the layer command does@@command.does.layer:Turn a map layer on or off`;
    case 'colour':
      return $localize`:Command box help, what the colour by command does@@command.does.colour:Colour the areas by an indicator`;
    case 'period':
      return $localize`:Command box help, what the period command does@@command.does.period:Show another period`;
    case 'live':
      return $localize`:Command box help, what the live command does@@command.does.live:Turn live layers on or off`;
    case 'trains':
      return $localize`:Command box help, what the trains command does@@command.does.trains:Scheduled trains on or off, at a time of day or through a whole day`;
    case 'panel':
      return $localize`:Command box help, what the panel command does@@command.does.panel:Show or hide the layer panel`;
    case 'table':
      return $localize`:Command box help, what the table command does@@command.does.table:Open or close the table of the map`;
    case 'reset':
      return $localize`:Command box help, what the reset command does@@command.does.reset:Show the whole map again`;
    case 'help':
      return $localize`:Command box help, what the help command does@@command.does.help:List the commands`;
    case 'count':
      return $localize`:Command box help, what the count question does@@analyst.does.count:Count a layer's points in a place or in view`;
    case 'top':
      return $localize`:Command box help, what the top question does@@analyst.does.top:The first places by an indicator`;
    case 'bottom':
      return $localize`:Command box help, what the bottom question does@@analyst.does.bottom:The last places by an indicator`;
    case 'value':
      return $localize`:Command box help, what the value question does@@analyst.does.value:An indicator's value in a place`;
    case 'nearest':
      return $localize`:Command box help, what the nearest question does@@analyst.does.nearest:A layer's nearest points, in a straight line`;
    case 'compare':
      return $localize`:Command box help, what the compare question does@@analyst.does.compare:Two places' values of an indicator`;
    case 'draw':
      return $localize`:Command box help, what the draw command does@@analyst.does.draw:Draw an area on the map and get its report`;
    case 'measure':
      return $localize`:Command box help, what the measure command does@@analyst.does.measure:Measure a straight-line distance on the map`;
    case 'around':
      return $localize`:Command box help, what the around command does@@analyst.does.around:List the nearest hospital, stop, school and more around a point`;
    case 'clear':
      return $localize`:Command box help, what the clear command does@@analyst.does.clear:Remove the area or the measured line`;
    case 'pin':
      return $localize`:Command box help, what the pin command does@@analyst.does.pin:Pin the selected place or feature to the watch list`;
    case 'pins':
      return $localize`:Command box help, what the pins command does@@analyst.does.pins:Empty the watch list`;
  }
}

/** The text a help line puts in the input: the command's first word and a space. */
export function templateInput(command: CommandName, words: CommandWords = COMMAND_WORDS): string {
  return `${words[command].shown[0]} `;
}

/** One line of the list; `countryName` names the map a point lies outside of. */
export function commandLine(
  action: CommandAction,
  countryName: string,
  words: CommandWords = COMMAND_WORDS,
): CommandLine {
  const line = (text: string, detail = '', disabled = false): CommandLine => ({
    text,
    detail,
    disabled,
  });
  switch (action.kind) {
    case 'template':
      return line(
        `${words[action.command].shown[0]} ${usage(action.command, words)}`.trim(),
        does(action.command),
      );
    case 'place':
      return line(
        $localize`:Command box line, go to a place; name is the place's name@@command.line.place:Go to ${action.place.name}:name:`,
        action.place.detail,
      );
    case 'point': {
      const text = $localize`:Command box and place search line, fly to a point; point is its coordinates (45.75000° N, 21.23000° E)@@command.line.point:Go to ${coordinateText(action.point)}:point:`;
      return action.inside
        ? line(text)
        : line(
            text,
            $localize`:A typed point lies outside the map's country; country is its name@@command.line.outside:Outside the map of ${countryName}:country:`,
            true,
          );
    }
    case 'overlay':
      return line(
        action.on
          ? $localize`:Command box line; layer is a map layer's title@@command.line.overlayOn:Turn on the layer ${action.title}:layer:`
          : $localize`:Command box line; layer is a map layer's title@@command.line.overlayOff:Turn off the layer ${action.title}:layer:`,
      );
    case 'indicator':
      return line(
        $localize`:Command box line; indicator is the indicator's name@@command.line.indicator:Colour the areas by ${action.label}:indicator:`,
        action.group,
      );
    case 'period':
      return line(
        $localize`:Command box line; period is a period of the map's indicator (2019)@@command.line.period:Show ${action.label}:period:`,
      );
    case 'live':
      if (action.title === null) {
        return line(
          action.on
            ? $localize`:Command box line, every live layer@@command.line.liveOn:Turn the live layers on`
            : $localize`:Command box line, every live layer@@command.line.liveOff:Turn the live layers off`,
        );
      }
      return line(
        action.on
          ? $localize`:Command box line; layer is a live layer's title@@command.line.liveLayerOn:Turn on the live layer ${action.title}:layer:`
          : $localize`:Command box line; layer is a live layer's title@@command.line.liveLayerOff:Turn off the live layer ${action.title}:layer:`,
      );
    case 'trains':
      return line(
        action.on
          ? $localize`:Command box line@@command.line.trainsOn:Turn the scheduled trains on`
          : $localize`:Command box line@@command.line.trainsOff:Turn the scheduled trains off`,
      );
    case 'trainsTime':
      return line(
        $localize`:Command box line; time is a time of day, hours and minutes@@command.line.trainsTime:Show the scheduled trains at ${clockText(action.seconds)}:time:`,
      );
    case 'trainsDay':
      return line(dayLabel(reducedMotion()), TRAINS_DETAIL);
    case 'panel':
      return line(
        action.open
          ? $localize`:Command box line@@command.line.panelShow:Show the layer panel`
          : $localize`:Command box line@@command.line.panelHide:Hide the layer panel`,
      );
    case 'table':
      return line(
        action.open
          ? $localize`:Command box line@@command.line.tableOpen:Open the table of the map`
          : $localize`:Command box line@@command.line.tableClose:Close the table of the map`,
      );
    case 'reset':
      return line($localize`:Command box line@@command.line.reset:Reset the view`);
    case 'help':
      return line($localize`:Command box line@@command.line.help:List the commands`);
    case 'question': {
      const q = questionLine(action.question);
      return line(q.text, q.detail);
    }
    case 'draw':
      return line(
        action.tool === 'circle'
          ? $localize`:Command box line, starts drawing a circle on the map@@analyst.line.drawCircle:Draw a circle on the map`
          : $localize`:Command box line, starts drawing a polygon on the map@@analyst.line.drawPolygon:Draw a polygon on the map`,
        $localize`:Detail of the draw lines, what follows once the box closes@@analyst.line.drawKeys:Then draw on the map`,
      );
    case 'measure':
      return line(
        $localize`:Command box line, starts measuring a distance on the map@@analyst.line.measure:Measure a distance on the map`,
      );
    case 'around':
      return line(
        $localize`:Command box line, starts the list of what is around a point the reader clicks next@@analyst.line.around:List what is around a point`,
        $localize`:Detail of the line that lists what is around a point, what follows once the box closes@@analyst.line.aroundClick:Then click the point on the map`,
      );
    case 'clearArea':
      return line(
        $localize`:Command box line, removes the drawn area or measured line@@analyst.line.clearArea:Remove the area or the measured line`,
      );
    case 'pin':
      return line(
        action.on
          ? $localize`:Command box line; name is the selected place's or feature's name@@analyst.line.pin:Pin ${action.name}:name: to the watch list`
          : $localize`:Command box line; name is the selected place's or feature's name@@analyst.line.unpin:Unpin ${action.name}:name: from the watch list`,
      );
    case 'pinsClear':
      return line(
        $localize`:Command box line; count is how many places and features are pinned@@analyst.line.pinsClear:Empty the watch list (${action.count}:count:)`,
      );
  }
}

/** The message under the input when the text gives no action to run. */
export function problemText(problem: CommandProblem, words: CommandWords = COMMAND_WORDS): string {
  switch (problem.kind) {
    case 'unknown':
      return $localize`:Command box, typed text is no command; text is what was typed, command the nearest command word@@command.problem.unknown:“${problem.text}:text:” is not a command. Closest: “${words[problem.closest].shown[0]}:command:”.`;
    case 'noMatch':
      return $localize`:Command box, a command's argument matches nothing; text is what was typed after the command@@command.problem.noMatch:Nothing matches “${problem.text}:text:”.`;
    case 'expecting':
      return $localize`:Command box, the go command typed without a place yet@@command.problem.expecting:Type a place name, or coordinates as lat, lng.`;
    case 'unavailable':
      return $localize`:Command box, a command with nothing to act on in this view; command is its word@@command.problem.unavailable:“${words[problem.command].shown[0]}:command:” has nothing to act on in this view.`;
    case 'question': {
      const inner = problem.problem;
      const how =
        inner.kind === 'expecting'
          ? `${words[inner.verb].shown[0]} ${usage(inner.verb, words)}`.trim()
          : '';
      return questionProblemText(inner, how);
    }
  }
}
