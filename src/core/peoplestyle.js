// People v2 switch (characters workstream, 2026-12-18). Pure: no three.js,
// no DOM. D approved it on 2026-12-18 (People Lab sheet, PR 236): the
// detailed pedestrian body (render/personbody.js) and the social clips of
// chatting pairs (core/pedanim.js). v2: false brings back the old people.
export const PEOPLE_STYLE = { v2: true };
export const peopleV2 = () => PEOPLE_STYLE.v2 || globalThis.__pjPeopleV2 === true;
