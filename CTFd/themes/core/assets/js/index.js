import CTFd from "@ctfdio/ctfd-js";

import dayjs from "dayjs";
import advancedFormat from "dayjs/plugin/advancedFormat";

import times from "./theme/times";
import styles from "./theme/styles";
import highlight from "./theme/highlight";

import alerts from "./utils/alerts";
import tooltips from "./utils/tooltips";
import collapse from "./utils/collapse";

import eventAlerts from "./utils/notifications/alerts";
import eventToasts from "./utils/notifications/toasts";
import eventRead from "./utils/notifications/read";

import "./components/language";

dayjs.extend(advancedFormat);
CTFd.init(window.init);

// Guard optional legacy challenge lifecycle hooks (preRender/postRender) and view scripts
// so custom challenge types without them can still render in the core theme.
CTFd.pages.challenge.displayChallenge = async function (challengeId, renderChallenge) {
  CTFd._internal.challenge = {};

  const config = CTFd.config;
  const challenge = await CTFd.pages.challenges.getChallenge(challengeId);

  if (CTFd._functions.challenge.displayChallenge) {
    CTFd._functions.challenge.displayChallenge(challenge);
  }

  const viewScript = challenge?.type_data?.scripts?.view;
  if (viewScript) {
    await CTFd.utils.ajax.getScript(config.urlRoot + viewScript);
  }

  const internal = CTFd._internal.challenge || (CTFd._internal.challenge = {});
  internal.data = challenge;

  if (typeof internal.preRender === "function") {
    internal.preRender();
  }

  if (CTFd._functions.challenge.renderChallenge) {
    CTFd._functions.challenge.renderChallenge(internal);
  } else if (renderChallenge) {
    renderChallenge(internal);
  }

  if (typeof internal.postRender === "function") {
    internal.postRender();
  }
};

(() => {
  styles();
  times();
  highlight();

  alerts();
  tooltips();
  collapse();

  eventRead();
  eventAlerts();
  eventToasts();
})();

export default CTFd;
