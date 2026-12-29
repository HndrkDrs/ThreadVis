/* *********************************************************************************************************************
 * This file is part of ThreadVis.
 * https://threadvis.github.io
 *
 * ThreadVis started as part of Alexander C. Hubmann-Haidvogel's Master's Thesis titled
 * "ThreadVis for Thunderbird: A Thread Visualisation Extension for the Mozilla Thunderbird Email Client"
 * at Graz University of Technology, Austria. An electronic version of the thesis is available online at
 * https://ftp.isds.tugraz.at/pub/theses/ahubmann.pdf
 *
 * Copyright (C) 2005, 2006, 2007 Alexander C. Hubmann
 * Copyright (C) 2007, 2008, 2009,
 *               2010, 2011, 2013, 2018, 2019,
 *               2020, 2021, 2022, 2023, 2024, 2025, 2026 Alexander C. Hubmann-Haidvogel
 *
 * ThreadVis is free software: you can redistribute it and/or modify it under the terms of the
 * GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License,
 * or (at your option) any later version.
 *
 * ThreadVis is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY;
 * without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
 * See the GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License along with ThreadVis.
 * If not, see <http://www.gnu.org/licenses/>.
 *
 * Version: $Id$
 * *********************************************************************************************************************
 * Colours the user assigned to their accounts in the account settings
 **********************************************************************************************************************/

const { MailServices } = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");

/**
 * Notification sent by Thunderbird and Betterbird after an account colour was changed or reset
 */
export const ACCOUNT_COLOUR_TOPIC = "server-color-changed";

/**
 * Get the colour of a server.
 * Betterbird stores it as attribute of the server, Thunderbird (after 140) in the folder tree properties.
 *
 * @param {nsIMsgIncomingServer} server - The server
 * @return {String} - The colour, or null if none is set
 */
const getServerColour = (server) => {
    let colour = server?.color;
    if (!colour) {
        try {
            const { FolderTreeProperties } =
                ChromeUtils.importESModule("resource:///modules/FolderTreeProperties.sys.mjs");
            colour = FolderTreeProperties.getColor(server.rootFolder.URI);
        } catch (e) {
            // not available in this version or not loaded yet
        }
    }
    // Betterbird treats black as "not set"
    return colour && colour !== "#000000" ? colour : null;
};

/**
 * Get the colour of the account a sent message belongs to.
 * The account is determined by the sender address, since sent messages may be stored in another account (e.g. in the
 * local folders). If several accounts share the address, the account the message is stored in is preferred.
 * If the address is unknown (e.g. an alias), the account the message is stored in is used.
 *
 * @param {String} email - The email address of the sender
 * @param {nsIMsgFolder} folder - The folder the message is stored in, may be missing
 * @return {String} - The colour, or null if the account has no colour
 */
export const getAccountColour = (email, folder) => {
    const address = email?.toLowerCase();
    const servers = MailServices.accounts.accounts
        .filter((account) => address && account.incomingServer
            && account.identities.some((identity) => identity.email?.toLowerCase() === address))
        .map((account) => account.incomingServer);
    const server = servers.find((candidate) => candidate.key === folder?.server?.key) ?? servers[0] ?? folder?.server;
    return server ? getServerColour(server) : null;
};
