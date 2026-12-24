import {
  Button,
  ButtonLink,
  EmptyState,
  ErrorNotice,
  Loading,
  PageHeader,
  Toast,
} from "@arch-desk/ui";
import { useState } from "react";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useLoaded } from "../use-loaded";
import { ChangesDrawer } from "./rules/ChangesDrawer";
import { RuleDrawer } from "./rules/RuleDrawer";
import { RuleList } from "./rules/RuleList";
import { TopStrip, Waiting } from "./rules/TopStrip";
import { VersionsDrawer } from "./rules/VersionsDrawer";
import "./facts.css";
import "./rules/rules.css";

interface NoRulesProps {
  repo: string | null;
  /** A version is loaded, and the strip above has the button for it. */
  waiting: boolean;
  connects: boolean;
  loads: boolean;
}

/** Nothing is published yet: what has to happen, and the button for whoever can do it. */
function NoRules({ repo, waiting, connects, loads }: NoRulesProps) {
  if (!repo) {
    return (
      <EmptyState
        title="No rules yet."
        action={
          connects && <ButtonLink href={href("connections")}>Connect your standards</ButtonLink>
        }
      >
        {connects
          ? "They come from your GitHub repo, or from files you upload."
          : "They come from GitHub or from files, once an administrator connects them."}
      </EmptyState>
    );
  }
  return (
    <EmptyState
      title="No rules in use yet."
      action={
        loads && !waiting && <ButtonLink href={href("connections")}>Load the standards</ButtonLink>
      }
    >
      {waiting
        ? "No review can start until the version above is checked and published."
        : `${repo} is connected, and nothing has been loaded from it yet.`}
    </EmptyState>
  );
}

/** The rules in use, and any new version waiting. */
function InUse({ api, me, path, onVersions }: PageProps & { onVersions: () => void }) {
  const { data, error, reload } = useLoaded(api.rules.standards);
  const [checking, setChecking] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const rule = path[0];

  return (
    <>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!data && !error && <Loading>Loading the rules…</Loading>}
      {data?.repo && <TopStrip standards={data} />}
      {data?.waiting && (
        <Waiting
          waiting={data.waiting}
          inUse={data.inUse?.number ?? null}
          me={me}
          onCheck={setChecking}
          onProblems={onVersions}
        />
      )}
      {data &&
        (data.inUse ? (
          <RuleList key={data.inUse.number} rules={data.rules} />
        ) : (
          <NoRules
            repo={data.repo}
            waiting={data.waiting !== null}
            connects={me.can.includes("rules.connect")}
            loads={me.can.includes("rules.sync")}
          />
        ))}
      {rule && (
        <RuleDrawer
          key={rule}
          api={api.rules}
          id={rule}
          onClose={() => {
            go("standards");
          }}
        />
      )}
      {checking !== null && (
        <ChangesDrawer
          api={api.rules}
          version={checking}
          canPublish={me.can.includes("rules.publish")}
          onClose={() => {
            setChecking(null);
          }}
          onPublished={async () => {
            setChecking(null);
            setDone(`Published rules version ${String(checking)}.`);
            await reload();
          }}
        />
      )}
      <Toast
        message={done}
        onClose={() => {
          setDone(null);
        }}
      />
    </>
  );
}

/** The rules in use, and any new version to check. #/standards/<rule> opens one. */
export function StandardsPage(props: PageProps) {
  const [versions, setVersions] = useState(false);
  const openVersions = () => {
    setVersions(true);
  };
  return (
    <>
      <PageHeader
        title="Standards"
        line="What every design is checked against, and how designs measure up. A signed decision keeps the version it was reviewed with."
        actions={
          // Only an administrator and a rules owner deal with the source.
          props.me.can.includes("rules.versions") && (
            <>
              <Button variant="secondary" onClick={openVersions}>
                Versions
              </Button>
              <ButtonLink variant="secondary" href={href("connections")}>
                Standards source
              </ButtonLink>
            </>
          )
        }
      />
      <InUse {...props} onVersions={openVersions} />
      {versions && (
        <VersionsDrawer
          api={props.api.rules}
          onClose={() => {
            setVersions(false);
          }}
        />
      )}
    </>
  );
}
