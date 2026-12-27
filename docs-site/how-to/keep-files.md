# Keep files in your account

Every account has 400 MB on the entrosana platform's server in Switzerland: for the files of your modules, for worksheets, for anything you want to link from a proposal.

## Steps

1. Open [your account page](https://entrosana.app/me), tab **My work**, section **Documents**.
2. Press **Upload a file**, choose the file, give it a title and press **Upload**. Up to 50 MB per file, 200 files per account.
3. Decide per file whether it is **public**. A public file has a link anyone can open; a private one only you, signed in. The platform gives our team no way to open a private file either; whoever administers the server could technically read it.
4. With **Edit** in a file's row you change its title, make it public or private, or delete it. A deleted file is gone from your account at once and from the nightly archive after about seven weeks at most; older copies outside this archive can still hold it ([Retention](/privacy/retention)).

## Accepted kinds

`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.md`, `.txt`, `.csv`, `.docx`, `.xlsx`, `.pptx`, `.odt`, `.ods`, `.odp`, `.zip`.

Other kinds are refused; the message names every accepted ending. A file can be renamed only through the API, and it keeps its ending.

## Links

A public file's link has the form `https://entrosana.app/api/files/<account>/<file>/<name>`. Use it in a proposal or on a module page. It stops working when the file is deleted, renamed or made private: the link carries the file's name, and any other name answers 404. It also stops working for others while the team holds your account [out of public view](/get-started/set-up-your-profile#report-a-page-or-a-file). A private file answers 404 to everyone but you. One delay to know: a copy that a browser or the delivery network fetched while the file was public can still be served for about five minutes after that.

> **Note:** Files count towards the record trail like everything else: upload, change and deletion are lines with the file number, not the content.
