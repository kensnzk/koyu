# Resolve headings and example inputs within a page

A page can describe several procedures. Each may have an “Example”
heading and use a different building. Requiring unique heading text
would repeat information in the parent heading. Using the first building
on the page for every fragment would send reviewers to the wrong input.

Use the Docusaurus heading writer for the site and its slug generator
for the offline build. Reserve explicit IDs before numbering repeated
headings. The package can build without installing the website.

Associate each fragment with the last complete example linked in the
preceding prose. Include that association in the review record so a
change of input requires review even when the fragment stays the same.
