### Fixed

- Claude: an agent set to a model that the CLI lists as its default (such as Opus 5.5) runs on that
  model. Before, the CLI's own `model` setting chose the model, so the agent could run on Fable and
  hit the Fable limit.
- Claude: when the plan refuses one model until a stated reset, the agent no longer goes back to that
  model every 15 minutes to be refused again. The hold stays until the reset. A message from you still
  lets the agent try once.
- Usage HUD: each provider shows "left" after its percent, and the window or the held model with its
  reset under its name. The web client shows a held model as the desktop does.
