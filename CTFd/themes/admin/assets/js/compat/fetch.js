import "whatwg-fetch";
import config from "./config";

const fetch = window.fetch;

export default (url, options) => {
  if (options === undefined) {
    options = {
      method: "GET",
      credentials: "same-origin",
      headers: {},
    };
  }
  url = config.urlRoot + url;

  if (options.headers === undefined) {
    options.headers = {};
  }
  options.credentials = "same-origin";
  options.headers["Accept"] = "application/json";
  options.headers["Content-Type"] = "application/json";
  options.headers["CSRF-Token"] = config.csrfNonce;

  return fetch(url, options)
    .then((response) => {
      if (response.status === 403) {
        alert("You do not have permission to perform this action.");
      } else if (response.status === 500) {
        alert("Internal server error");
      }
      return response;
    })
    .catch((error) => {
      if (error instanceof TypeError) {
        alert("Network error. Could not connect to the server.");
      }
      throw error;
    });
};
