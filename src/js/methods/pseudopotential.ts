import { type BaseMethod, type FileDataItem } from "@mat3ra/esse/dist/js/types";
import { PseudopotentialFilter, PseudopotentialMetaProperty } from "@mat3ra/prode";
import _ from "underscore";

import { Method } from "../method";

export type ExchangeCorrelation = {
    approximation: string;
    functional: string;
};

export type PseudopotentialSelectionFilter = Pick<
    PseudopotentialFilter,
    "elements" | "appName" | "exchangeCorrelation"
> & {
    /** Version of the application, e.g. "5.4.4". Required for the applications listed below. */
    appVersion?: string;
};

/**
 * Applications whose pseudopotentials are released together with the application, e.g. the POTCAR
 * sets of VASP: a version of these must only use the pseudopotentials of its own release line,
 * otherwise results cannot be reproduced. Other applications (espresso, q3) use any version.
 */
const APPLICATIONS_WITH_RELEASED_PSEUDOPOTENTIALS = ["vasp"];

/**
 * Version of the pseudopotentials an application version is tied to: its release line, e.g.
 * VASP 5.4.4 -> "5.4". Undefined when the application is not tied to one.
 */
function getPseudopotentialVersion(appName?: string, appVersion?: string) {
    if (!appName || !APPLICATIONS_WITH_RELEASED_PSEUDOPOTENTIALS.includes(appName)) {
        return undefined;
    }
    if (!appVersion) {
        throw new Error(`Application version is required to find pseudopotentials: ${appName}`);
    }
    return appVersion.split(".").slice(0, 2).join(".");
}

/**
 * Keeps the pseudopotentials of the given version, e.g. only the 5.4 POTCARs for VASP 5.4.4.
 * Pseudopotentials without a version, such as user uploads, are kept.
 */
function filterByPseudopotentialVersion(pseudos: PseudopotentialMetaProperty[], version?: string) {
    if (!version) return pseudos;
    return pseudos.filter((pseudo) => !pseudo.version || pseudo.version === version);
}

export class PseudopotentialMethod extends Method {
    get pseudo(): FileDataItem[] {
        return this.methodData.pseudo ?? [];
    }

    get allPseudo(): FileDataItem[] {
        return this.methodData.allPseudo ?? [];
    }

    get pseudopotentials() {
        return this.pseudo.map((config) => new PseudopotentialMetaProperty(config));
    }

    get allPseudopotentials() {
        return this.allPseudo.map((config) => new PseudopotentialMetaProperty(config));
    }

    hasPseudopotentialFor(element: string): boolean {
        return Boolean(this.pseudopotentials.find((pseudo) => pseudo.element === element));
    }

    setPseudopotentialPerElement(pseudo?: PseudopotentialMetaProperty) {
        if (!pseudo) {
            this.setPseudopotentials([]);
            return;
        }
        const filtered = this.pseudopotentials.filter((item) => item.element !== pseudo.element);

        this.setPseudopotentials([...filtered, pseudo]);
    }

    addToAllPseudos(pseudos: PseudopotentialMetaProperty | PseudopotentialMetaProperty[]) {
        const list = Array.isArray(pseudos) ? pseudos : [pseudos];
        this.setAllPseudopotentials([...this.allPseudopotentials, ...list]);
    }

    setPseudopotentials(pseudopotentials: PseudopotentialMetaProperty[]) {
        this.setData({
            ...this.methodData,
            pseudo: _.sortBy(pseudopotentials, "element").map((item) => item.toJSON()),
        });
    }

    setAllPseudopotentials(pseudopotentials: PseudopotentialMetaProperty[]) {
        this.setData({
            ...this.methodData,
            allPseudo: _.sortBy(pseudopotentials, "element").map((item) => item.toJSON()),
        });
    }

    toJSONWithCleanData(exclude: string[] = []): BaseMethod {
        return super.toJSONWithCleanData(exclude.concat(["allPseudo"]));
    }

    updateMethodDataByApplicationAndMaterials(
        methodDataItems: PseudopotentialMetaProperty[],
        { appVersion, ...pseudoFilter }: PseudopotentialSelectionFilter,
    ) {
        const pseudopotentialVersion = getPseudopotentialVersion(pseudoFilter.appName, appVersion);
        const typeFilter = { type: this.subtype };
        let pseudos = PseudopotentialMetaProperty.applyPseudoFilters(methodDataItems, {
            ...pseudoFilter,
            ...typeFilter,
        });
        pseudos = filterByPseudopotentialVersion(pseudos, pseudopotentialVersion);

        // sorting pseudos, this is very hacky! TODO: find better approach for default pseudos per application
        if (this.subtype === "us") {
            pseudos = PseudopotentialMetaProperty.sortPseudosByPattern(pseudos);
        }
        pseudos = PseudopotentialMetaProperty.sortByPathApplicationSpecific(
            pseudos,
            pseudoFilter.appName,
            pseudopotentialVersion,
        );
        pseudos = PseudopotentialMetaProperty.filterUnique(pseudos);

        this.setAllPseudopotentials(pseudos);
        this.setSearchText(this.searchText);

        // if searchText is present => use it to filter the pseudos before selecting one per element
        pseudos = PseudopotentialMetaProperty.safelyFilterRawDataBySearchText(
            pseudos,
            this.searchText,
        );

        const newFilter = {
            elements: pseudoFilter.elements,
            appName: pseudoFilter.appName,
            exchangeCorrelation: pseudoFilter.exchangeCorrelation,
            searchText: this.searchText,
            ...typeFilter,
        };

        // try to keep previously selected pseudos
        // TODO: rework creating/updating method data items once methodData has been removed from store
        const filteredSelected = filterByPseudopotentialVersion(
            PseudopotentialMetaProperty.applyPseudoFilters(this.pseudopotentials, newFilter),
            pseudopotentialVersion,
        );

        // set first pseudopotentials as selected per element, prioritize already selected
        pseudoFilter.elements?.forEach((el) => {
            const selected = filteredSelected.find((p) => p.element === el);
            const pseudo = selected || pseudos.find((p) => p.element === el);
            this.setPseudopotentialPerElement(pseudo);
        });

        return this;
    }
}
