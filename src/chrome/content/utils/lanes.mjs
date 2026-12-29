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
 * Assign lanes (rows) to messages for the view "branches below each other".
 **********************************************************************************************************************/

/**
 * What a branch (including all its nested branches) occupies.
 * Lanes are relative to the lane of the branch.
 *
 * @typedef {Object} Block
 * @property {Array<{container: PositionedContainer, lane: Number}>} members - All messages
 * @property {Array<{lane: Number, from: Number, to: Number}>} rows - Horizontally occupied parts of lanes
 * @property {Array<{lane: Number, x: Number}>} crossings - Vertical connectors passing through lanes
 */

/**
 * Check if a connector would cut through an occupied part of a lane.
 * Touching the start is fine: replies to the same message share the vertical part of their connector.
 */
const cuts = (crossing, row) => crossing.lane === row.lane && row.from < crossing.x && crossing.x <= row.to;

/**
 * Check if two blocks can be drawn together without overlapping or crossing
 *
 * @param {Block} one - The first block
 * @param {Block} two - The second block
 * @return {Boolean} - True if there is no conflict
 */
const fits = (one, two) =>
    !one.rows.some((a) => two.rows.some((b) => a.lane === b.lane && a.from <= b.to && b.from <= a.to))
    && !one.crossings.some((crossing) => two.rows.some((row) => cuts(crossing, row)))
    && !two.crossings.some((crossing) => one.rows.some((row) => cuts(crossing, row)));

/**
 * Move a block down
 *
 * @param {Block} block - The block
 * @param {Number} offset - Number of lanes to move
 * @return {Block} - The moved block
 */
const moveDown = (block, offset) => ({
    members: block.members.map((item) => ({ ...item, lane: item.lane + offset })),
    rows: block.rows.map((item) => ({ ...item, lane: item.lane + offset })),
    crossings: block.crossings.map((item) => ({ ...item, lane: item.lane + offset }))
});

/**
 * Add a block to another one, on the topmost lane on which it fits
 *
 * @param {Block} target - The block to add to
 * @param {Block} block - The block to add
 * @param {Number} firstLane - The topmost lane to try
 * @param {Number} connectorX - x position of the connector down from lane 0, undefined if there is none
 */
const place = (target, block, firstLane, connectorX) => {
    let lane = firstLane;
    let moved = moveDown(block, lane);
    while (!fits(target, moved)) {
        lane++;
        moved = moveDown(block, lane);
    }
    if (connectorX !== undefined) {
        for (let passed = 1; passed < lane; passed++) {
            moved.crossings.push({ lane: passed, x: connectorX });
        }
    }
    target.members.push(...moved.members);
    target.rows.push(...moved.rows);
    target.crossings.push(...moved.crossings);
};

/**
 * Assign a lane to every container.
 * The first reply to a message continues on the lane of the message, every further reply starts a new branch on a
 * lane below. Branches share a lane if they do not overlap horizontally. If they do overlap, the branch that starts
 * later is placed closer to the message it starts from, so that no connector crosses another branch.
 *
 * @param {Array<PositionedContainer>} containers - All positioned containers of the thread
 * @return {Map<String, Number>} - Container id -> lane index (0 = top)
 */
export const getLanes = (containers) => {
    const sorted = containers.toSorted((a, b) => a.x - b.x);
    const replies = new Map(sorted.map((container) => [container.id, []]));
    sorted.forEach((container) => replies.get(container.parent?.id)?.push(container));

    const layoutBranch = (first) => {
        // follow the first replies, everything else starts a nested branch
        const block = { members: [], rows: [], crossings: [] };
        const nested = [];
        let last = first;
        for (let current = first; current; current = replies.get(current.id)[0]) {
            block.members.push({ container: current, lane: 0 });
            nested.push(...replies.get(current.id).slice(1));
            last = current;
        }
        // the connector from the parent is part of the lane
        block.rows.push({ lane: 0, from: first.parent?.x ?? first.x, to: last.x });

        // start with the rightmost branch: a connector further left can then pass on the left of all placed branches
        nested.sort((a, b) => b.parent.x - a.parent.x || a.x - b.x);
        for (const branch of nested) {
            place(block, layoutBranch(branch), 1, branch.parent.x);
        }
        return block;
    };

    const all = { members: [], rows: [], crossings: [] };
    sorted.filter((container) => !container.parent).forEach((root) => place(all, layoutBranch(root), 0));
    return new Map(all.members.map(({ container, lane }) => [container.id, lane]));
};
