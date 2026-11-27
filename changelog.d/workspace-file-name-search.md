### Fixed

- When you open a file link that names only a file, such as `layout.json`, OpenBot opens the file when it
  is in a subfolder of the agent's workspace. Before, the link showed "Nothing exists at layout.json in
  the agent workspace." This also works for a member of a joined server, on the desktop and in the web
  client. When two files have the same name, the link still shows the error, so it does not open the
  wrong file. An image in a message still shows only the file at its exact path. A joined server must
  also be on the new version.
