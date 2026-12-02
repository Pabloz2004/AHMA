// The current time for AppLogic. Tests can replace `now` to check time-based rules.
export const clock = {
  now: (): Date => new Date(),
};
