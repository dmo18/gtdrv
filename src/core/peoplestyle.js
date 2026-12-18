// People v2 switch (characters workstream, 2026-12-18). Pure: no three.js,
// no DOM. Off until D approves the People Lab sheet: the detailed
// pedestrian body (render/personbody.js) and the social clips of chatting
// pairs (core/pedanim.js). The lab turns it on with
// globalThis.__pjPeopleV2 = true before the first figure is built.
export const PEOPLE_STYLE = { v2: false };
export const peopleV2 = () => PEOPLE_STYLE.v2 || globalThis.__pjPeopleV2 === true;
