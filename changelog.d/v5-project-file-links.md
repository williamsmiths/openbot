### Fixed

- In a V5 project channel, a file link that a V5 Lead writes relative to the project folder, such as
  `analysis/contracts/api.yaml`, now opens. Before, each such link showed "Nothing exists at … in the
  agent workspace.", because OpenBot looked only in the agent's workspace and not in the project folder
  where the Lead works. The host reads the registered V5 projects again after a few seconds, so a project
  that you add later also works with no restart. When two project folders have the same path, the link
  still shows the error, so it does not open the wrong file. File links work for you on this computer
  and for an owner or admin of a joined server; a folder link in a project folder works only on this
  computer. A member still opens only files in the agent's workspace.
