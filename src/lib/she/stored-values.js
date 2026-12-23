// The database keeps the older spelling for a few saved values (the role 'HSE Admin',
// the hazard status 'Pending HSE Review' and entries written before the rename).
// The app shows SHE everywhere and translates here, so no data has to be changed.
export const fromStored = (value) => (typeof value === 'string' ? value.replace(/\bHSE\b/g, 'SHE') : value);
export const toStored = (value) => (typeof value === 'string' ? value.replace(/\bSHE\b/g, 'HSE') : value);
