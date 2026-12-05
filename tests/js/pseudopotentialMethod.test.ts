import { PseudopotentialMetaProperty } from "@mat3ra/prode";
import { expect } from "chai";

import { PseudopotentialMethod } from "../../src/js/methods/pseudopotential";

describe("PseudopotentialMethod.updateMethodDataByApplicationAndMaterials", () => {
    const exchangeCorrelation = {
        functional: "pbe" as const,
        approximation: "gga" as const,
    };

    const methodDataItems = [
        new PseudopotentialMetaProperty({
            exchangeCorrelation,
            element: "Si",
            hash: "us-hash",
            path: "/export/share/pseudo/si/gga/pbe/gbrv/1.0/us/si_pbe_gbrv_1.0.upf",
            filename: "si_pbe_gbrv_1.0.upf",
            apps: ["espresso"],
            source: "gbrv",
            type: "us",
        }),
        new PseudopotentialMetaProperty({
            exchangeCorrelation,
            element: "Si",
            hash: "nc-hash",
            path: "/export/share/pseudo/si/gga/pbe/dojo-oncv/0.4/nc/si_pbe_dojo-oncv_0.4.upf",
            filename: "si_pbe_dojo-oncv_0.4.upf",
            apps: ["espresso"],
            source: "dojo-oncv",
            type: "nc",
        }),
    ];

    it("selects norm-conserving pseudos when method subtype is nc", () => {
        const method = new PseudopotentialMethod({
            type: "pseudopotential",
            subtype: "nc",
            data: {},
        });

        method.updateMethodDataByApplicationAndMaterials(methodDataItems, {
            elements: ["Si"],
            appName: "espresso",
            exchangeCorrelation,
        });

        expect(method.pseudopotentials).to.have.length(1);
        expect(method.pseudopotentials[0].type).to.equal("nc");
        expect(method.pseudopotentials[0].filename).to.equal("si_pbe_dojo-oncv_0.4.upf");
    });

    it("prefers gbrv ultrasoft pseudos when method subtype is us", () => {
        const method = new PseudopotentialMethod({
            type: "pseudopotential",
            subtype: "us",
            data: {},
        });

        method.updateMethodDataByApplicationAndMaterials(methodDataItems, {
            elements: ["Si"],
            appName: "espresso",
            exchangeCorrelation,
        });

        expect(method.pseudopotentials).to.have.length(1);
        expect(method.pseudopotentials[0].type).to.equal("us");
        expect(method.pseudopotentials[0].filename).to.equal("si_pbe_gbrv_1.0.upf");
    });

    describe("pseudopotential version", () => {
        const vaspPseudopotential = (variant: string, version?: string) =>
            new PseudopotentialMetaProperty({
                exchangeCorrelation,
                element: "Si",
                hash: `${version}-${variant}`,
                path: `/export/share/pseudo/si/gga/pbe/vasp/${version}/paw/${variant}/POTCAR`,
                filename: "POTCAR",
                apps: ["vasp"],
                source: "vasp",
                type: "paw",
                ...(version ? { version } : {}),
            } as ConstructorParameters<typeof PseudopotentialMetaProperty>[0]);

        const olderDefault = vaspPseudopotential("default", "5.2");
        const fractional = vaspPseudopotential(".25", "5.4");
        const matchingDefault = vaspPseudopotential("default", "5.4");
        const userUpload = vaspPseudopotential("uploaded");
        const vaspMethodDataItems = [olderDefault, fractional, matchingDefault, userUpload];
        const vaspFilter = { elements: ["Si"], appName: "vasp", exchangeCorrelation };

        const createMethod = () =>
            new PseudopotentialMethod({ type: "pseudopotential", subtype: "paw", data: {} });

        it("selects the default pseudo of the given version", () => {
            const method = createMethod();

            method.updateMethodDataByApplicationAndMaterials(vaspMethodDataItems, {
                ...vaspFilter,
                appVersion: "5.4.4",
            });

            expect(method.pseudopotentials.map((pseudo) => pseudo.path)).to.deep.equal([
                matchingDefault.path,
            ]);
        });

        it("offers only pseudos of the given version and those without a version", () => {
            const method = createMethod();

            method.updateMethodDataByApplicationAndMaterials(vaspMethodDataItems, {
                ...vaspFilter,
                appVersion: "5.4.4",
            });

            expect(method.allPseudopotentials.map((pseudo) => pseudo.path)).to.have.members([
                fractional.path,
                matchingDefault.path,
                userUpload.path,
            ]);
        });

        it("replaces a previously selected pseudo of another version", () => {
            const method = createMethod();
            method.setPseudopotentials([olderDefault]);

            method.updateMethodDataByApplicationAndMaterials(vaspMethodDataItems, {
                ...vaspFilter,
                appVersion: "5.4.4",
            });

            expect(method.pseudopotentials.map((pseudo) => pseudo.path)).to.deep.equal([
                matchingDefault.path,
            ]);
        });

        it("keeps a previously selected pseudo of the given version", () => {
            const method = createMethod();
            method.setPseudopotentials([fractional]);

            method.updateMethodDataByApplicationAndMaterials(vaspMethodDataItems, {
                ...vaspFilter,
                appVersion: "5.4.4",
            });

            expect(method.pseudopotentials.map((pseudo) => pseudo.path)).to.deep.equal([
                fractional.path,
            ]);
        });

        it("uses the release line of the application version, not the full version", () => {
            const method = createMethod();

            method.updateMethodDataByApplicationAndMaterials(vaspMethodDataItems, {
                ...vaspFilter,
                appVersion: "5.4.6",
            });

            expect(method.pseudopotentials.map((pseudo) => pseudo.path)).to.deep.equal([
                matchingDefault.path,
            ]);
        });

        it("requires the application version for VASP", () => {
            const method = createMethod();

            expect(() =>
                method.updateMethodDataByApplicationAndMaterials(vaspMethodDataItems, vaspFilter),
            ).to.throw("Application version is required");
        });

        it("offers every version for an application not tied to a pseudopotential release", () => {
            const method = createMethod();
            const espressoPseudopotentials = [olderDefault, fractional].map(
                (pseudo) =>
                    new PseudopotentialMetaProperty({ ...pseudo.toJSON(), apps: ["espresso"] }),
            );

            method.updateMethodDataByApplicationAndMaterials(espressoPseudopotentials, {
                ...vaspFilter,
                appName: "espresso",
                appVersion: "6.3",
            });

            expect(method.allPseudopotentials).to.have.length(espressoPseudopotentials.length);
        });
    });
});
