<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Revenue: manual entries live in revenue_* tables written only via save_revenue_entry/delete_revenue_entry RPCs; invoice-payment revenue and hours-based people shares are computed at read time in src/lib/revenue/api.ts — never stored, so they always match their source data.
