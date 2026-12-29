// Pours one job at a time: opens the optics one after another, moves the
// glass in between if there is something to move it with, and can be stopped
// at any moment - which always closes the open optic first.
//
// A job is {stops: [{slot, bottle, positionMm, doses: [{openMs, ml}]}]}, in
// pouring order.
const actuatorModule = require('./actuator');

const DOSE_MS = 10000; // an open optic, and time for it to drain and refill
const OPEN_MS = 4000; // a full dose
const BIG_OPEN_MS = 6000; // a full dose of a 50 ml measure, slower to drain
const DRIP_MS = 1000; // after closing, before the glass may move

// A closed optic only refills, so the glass need not wait for it: only the same
// optic's next dose does. The longest one stop takes; `previous` is the stop
// before it.
function stopMs(stop, previous) {
  const refill = (d) => DOSE_MS - d.openMs;
  const again = previous && previous.slot === stop.slot ? refill(previous.doses[previous.doses.length - 1]) - DRIP_MS : 0;
  const last = stop.doses[stop.doses.length - 1];
  return Math.max(again, 0) + (stop.doses.length - 1) * DOSE_MS + last.openMs + DRIP_MS;
}

class Stopped extends Error {}

// options: {
//   openServo(slot), holdServo(slot), closeServo(slot),
//   carriage: null | {config, driver},
//   advanceBelt(), beltMs          without a carriage: between shot glasses
//   onDose(stop, dose), onChange(servos)
// }
function createPourer(options) {
  let job = null; // {abort(error), aborted: Promise}
  const slots = options.slotCount;
  let parked = false; // the carriage is where the last trip left it: at home
  const fullAt = []; // slot -> when its optic has refilled

  function estimateMs(plan) {
    const times = plan.stops.map((stop, i) => stopMs(stop, plan.stops[i - 1]));
    // The first optic may still be refilling from the pour before.
    const first = plan.stops.length ? Math.max((fullAt[plan.stops[0].slot] || 0) - performance.now(), 0) : 0;
    if (options.carriage) {
      return actuatorModule.estimateMs(options.carriage.config, plan.stops, times, parked) + Math.ceil(first);
    }
    const belt = plan.belt ? (plan.stops.length - 1) * options.beltMs : 0;
    return Math.ceil(first) + times.reduce((sum, ms) => sum + ms, 0) + belt;
  }

  // Resolves when everything is poured and the glass is back; rejects with
  // Stopped, or with what went wrong. Call only when not busy.
  async function pour(plan) {
    let abort;
    const aborted = new Promise((resolve, reject) => (abort = reject));
    aborted.catch(() => {});
    const mine = (job = {abort});
    const wait = (ms) => {
      let timer;
      const slept = new Promise((resolve) => (timer = setTimeout(resolve, ms)));
      return Promise.race([slept, aborted]).finally(() => clearTimeout(timer));
    };
    const show = (slot) => options.onChange(Array.from({length: slots}, (_, i) => i === slot));

    const dose = async (stop, d) => {
      const refill = (fullAt[stop.slot] || 0) - performance.now();
      if (refill > 0) await wait(refill);
      options.onDose(stop, d);
      show(stop.slot);
      options.openServo(stop.slot);
      try {
        await wait(d.openMs / 2);
        options.holdServo(stop.slot);
        await wait(d.openMs / 2);
      } finally {
        options.closeServo(stop.slot);
        fullAt[stop.slot] = performance.now() + DOSE_MS - d.openMs;
      }
      await wait(DRIP_MS);
      show(-1);
    };

    try {
      if (options.carriage) {
        parked = false;
        const {config, driver} = options.carriage;
        await actuatorModule.runTrip({config, driver, stops: plan.stops, dose, sleep: wait});
        parked = true;
      } else {
        for (const [i, stop] of plan.stops.entries()) {
          if (i > 0 && plan.belt) {
            options.advanceBelt();
            await wait(options.beltMs);
          }
          for (const d of stop.doses) await dose(stop, d);
        }
      }
    } finally {
      if (job === mine) job = null;
      show(-1);
    }
  }

  // Returns whether there was anything to stop.
  function stop(why) {
    if (!job) return false;
    job.abort(new Stopped(why || 'Stopped'));
    if (options.carriage) options.carriage.driver.stop();
    return true;
  }

  return {pour, stop, estimateMs, busy: () => job !== null};
}

module.exports = {createPourer, Stopped, DRIP_MS, DOSE_MS, OPEN_MS, BIG_OPEN_MS};
