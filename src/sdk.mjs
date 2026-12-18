import { doctor, runAgentOs, setupAgentOs, shipRepo, VERSION } from "./os.mjs";

export class TalocodeAgentOS {
  constructor(options = {}) {
    this.home = options.home;
    this.policy = options.policy;
  }

  up() {
    return setupAgentOs(this.home);
  }

  run(input) {
    const task = typeof input === "string" ? input : input?.task;
    const extra = typeof input === "string" ? {} : input || {};
    return runAgentOs({ ...extra, task, home: extra.home || this.home, policy: extra.policy || this.policy });
  }

  ship(repo) {
    return shipRepo(repo);
  }

  doctor() {
    return doctor(this.home);
  }
}

export { doctor, runAgentOs, setupAgentOs, shipRepo, VERSION };
