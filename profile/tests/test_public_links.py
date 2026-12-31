"""Synthetic link visibility proof, including public nonmerged PR URLs."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest import mock

from profile.sync import github, public_links, public_inventory


class PublicLinksTests(unittest.TestCase):
    def test_literal_web_raw_api_paths_and_encoded_link(self):
        text = '''
        <a href="https://github.com/PublicOwner/PublicRepo/pull/42">PR</a>
        <a href="https://github.com/publicowner&#x2f;publicrepo/issues/7">Issue</a>
        "https://raw.githubusercontent.com/publicowner/publicrepo/main/readme"
        "https://api.github.com/repos/publicowner/publicrepo/pulls/42"
        "https://github.com/publicowner/publicrepo.git"
        "https://github.com/axisrow?tab=repositories"
        "https://github.com/search?q=arbitrary-token"
        '''
        self.assertEqual(public_links.text_links(text), {"publicowner/publicrepo"})

    def test_explicit_ports_and_dns_root_dot(self):
        for url in ("https://github.com:443/Owner/Repo/pull/42", "https://github.com.:443/owner/repo", "https://api.github.com:443/repos/owner/repo/pulls/42", "https://raw.githubusercontent.com:443/owner/repo/main/README", "https://www.github.com:443/owner/repo"):
            with self.subTest(url=url):
                self.assertEqual(public_links.text_links(url), {"owner/repo"})

    def test_unknown_static_repo_never_used_as_api_input(self):
        inventory = ({"public": "public"}, {})
        with mock.patch.object(github, "api_get") as api, mock.patch.object(github, "graphql") as gql:
            with self.assertRaisesRegex(ValueError, "public GitHub repository link verification refused"):
                public_links.verify_live({"unindexed-secret/unknown"}, inventory, {"repos": []})
        api.assert_not_called()
        gql.assert_not_called()

    def test_independent_public_hit_metadata_rechecked_without_pr_number(self):
        hit = ("PublicOwner/PublicRepo", 42, False)
        inventory = ({}, {("publicowner/publicrepo", 42): hit})
        with mock.patch.object(github, "api_get", return_value=({"private": False, "visibility": "public"}, 200)) as api, \
                mock.patch.object(github, "graphql") as gql:
            receipt = public_links.verify_live({"publicowner/publicrepo"}, inventory, {"repos": []})
        api.assert_called_once_with("repos/PublicOwner/PublicRepo", tolerate=(404,))
        gql.assert_not_called()
        self.assertEqual(receipt, {"schema": 1, "repos": ["publicowner/publicrepo"]})

    def test_private_or_unconfirmed_independently_hit_repo_refuses_proof(self):
        inventory = ({}, {("publicowner/publicrepo", 42): ("PublicOwner/PublicRepo", 42, False)})
        for result in (({"private": True, "visibility": "private"}, 200), (None, 404),
                       ({"private": False}, 200)):
            with self.subTest(result=result), mock.patch.object(github, "api_get", return_value=result):
                with self.assertRaises(ValueError):
                    public_links.verify_live({"publicowner/publicrepo"}, inventory, {"repos": []})

    def test_owner_and_snapshot_public_repos_reuse_same_refresh_evidence(self):
        inventory = ({"public": "Public"}, {})
        links = {f"{public_inventory.PUBLIC_HANDLE}/public", "external/public"}
        with mock.patch.object(github, "api_get") as api, mock.patch.object(github, "graphql") as gql:
            self.assertEqual(public_links.verify_live(links, inventory, {"repos": ["External/Public"]})["repos"],
                             sorted(links))
        api.assert_not_called()
        gql.assert_not_called()

    def test_vendored_license_source_rechecked_not_unconditional_allow(self):
        with mock.patch.object(github, "api_get", return_value=({"private": False, "visibility": "public"}, 200)) as api:
            self.assertEqual(public_links.verify_live({"vercel/geist-font"}, ({}, {}), {"repos": []})["repos"], ["vercel/geist-font"])
        api.assert_called_once_with("repos/vercel/geist-font", tolerate=(404,))
        with mock.patch.object(github, "api_get", return_value=({"private": True, "visibility": "private"}, 200)):
            with self.assertRaises(ValueError):
                public_links.verify_live({"vercel/geist-font"}, ({}, {}), {"repos": []})

    def test_offline_receipt_unknown_link_rejected_without_network(self):
        with TemporaryDirectory() as tmp:
            receipt = Path(tmp) / "public-links.json"
            receipt.write_text(json.dumps({"schema": 1, "repos": ["publicowner/publicrepo"]}))
            with mock.patch.object(github, "api_get") as api, mock.patch.object(github, "graphql") as gql:
                public_links.verify_receipt(public_links.text_links("https://github.com/publicowner/publicrepo/pull/123456"), receipt)
                with self.assertRaises(ValueError):
                    public_links.verify_receipt(public_links.text_links("https://github.com/unknown/hidden/pull/42"), receipt)
            api.assert_not_called()
            gql.assert_not_called()
