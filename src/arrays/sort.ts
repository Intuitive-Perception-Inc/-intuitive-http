
type ArrayOrderByItem<T> = keyof T | { [key in keyof T]?: boolean } | ((obj: T) => unknown) | { cb: (obj: T) => unknown; descending: boolean };
type ArraySortOptions = { descending?: boolean, descendNull?: boolean };

const sort = (a: any, b: any, descending: boolean, descendNull: boolean) =>
    ((a === null && b === null) ||
        (a === undefined && b === undefined) ||
        (a === null && b === undefined) ||
        (a === undefined && b === null)) ? 0 :
        (a === null || a === undefined ? (descendNull ? 1 : -1) :
            (b === null || b === undefined ? (descendNull ? -1 : 1) :
                (!descending ? (a > b ? 1 : a < b ? -1 : 0) : (a < b ? 1 : a > b ? -1 : 0))));

function sortArr<T>(array: T[], orderBy: ArrayOrderByItem<T> | ArrayOrderByItem<T>[], descending?: ArraySortOptions | boolean): T[] {
    let sorted: T[] = [];
    let desc = typeof descending === 'boolean' ? descending : typeof descending === 'object' ? descending.descending ?? false : false;
    let descendNull = typeof descending === 'object' ? descending.descendNull ?? true : true;

    if (!Array.isArray(orderBy)) {
        if (typeof orderBy === 'function') {
            array.sort((a, b) => sort(orderBy(a), orderBy(b), desc, descendNull));
        }
        else if (typeof orderBy === 'object' && Object.prototype.hasOwnProperty.call(orderBy, 'cb')) {
            let orderByObj = orderBy as { cb: (obj: T) => unknown, descending: boolean };
            array.sort((a, b) => sort(orderByObj.cb(a), orderByObj.cb(b), orderByObj.descending, descendNull));
        }
        else {
            let field = typeof orderBy === 'object' ? Object.keys(orderBy)[0] as keyof T : orderBy;
            descending = typeof orderBy === 'object' ? (orderBy as any)[Object.keys(orderBy)[0]] as boolean : descending || false;
            array.sort((a, b) => sort(a[field], b[field], desc, descendNull));
        }
        sorted = array;
    }
    else if (orderBy.length > 0 && array.length > 0) {
        let sortBy = orderBy[0];
        let field: keyof T | undefined;
        let descending: boolean;


        if (typeof sortBy === 'function') {
            array.sort((a, b) => sort(sortBy(a), sortBy(b), false, descendNull));
        }
        else if (typeof sortBy === 'object' && Object.prototype.hasOwnProperty.call(sortBy, 'cb')) {
            let orderByObj = sortBy as { cb: (obj: T) => unknown, descending: boolean };
            array.sort((a, b) => sort(orderByObj.cb(a), orderByObj.cb(b), orderByObj.descending, descendNull));
        }
        else {
            field = typeof sortBy === 'object' ? Object.keys(sortBy)[0] as keyof T : sortBy;
            descending = typeof sortBy === 'object' ? (sortBy as any)[Object.keys(sortBy)[0]] as boolean : false;
            array.sort((a, b) => sort(a[field!], b[field!], descending, descendNull));
        }

        let set = new Set<unknown>();

        let getCompareValue = (itm: T) => {
            if (typeof sortBy === 'function') {
                return sortBy(itm);
            }
            else if (typeof sortBy === 'object' && Object.prototype.hasOwnProperty.call(sortBy, 'cb')) {
                let orderByObj = sortBy as { cb: (obj: T) => unknown, descending: boolean };
                return orderByObj.cb(itm);
            }
            else {
                return itm[field!];
            }
        }

        for (let item of array) {
            if (!set.has(getCompareValue(item))) {
                set.add(getCompareValue(item));

                let sameValueItems = array.filter(i => getCompareValue(i) === getCompareValue(item));

                sorted.push(...sortArr(sameValueItems, orderBy.slice(1)));
            }
        }
    }
    else if (array.length > 0) {
        sorted = array;
    }

    return sorted;
}

// ## ------ Sort Array With `Then By` Support ---------------------------------------
// This function allows sorting an array with support for `then by` clauses, enabling multi-level sorting based on different criteria.
// You can specify multiple levels of sorting by providing an array of `then by` clauses, each defining a key or a function to sort by,
// along with the sort order.
//
// Simple sort by the `name` property of an object in the array and in descending order
// ```ts
// let sortedArray = sortArray(myArray, 'name');
// sortedArray = sortArray(myArray, 'name', true); // descending order
// sortedArray = sortArray(myArray, { 'name': true }); // descending order
// ```
//
// Sort array by name then by age in various orders.
// ```ts
// let sortedArray = sortArray(myArray, ['name', 'age']); // both ascending order
// sortedArray = sortArray(myArray, [{ 'name': true }, { 'age': false }]); // name descending, age ascending
// ```
//
// Note: You can only specify one property per array element. If you specify more than one property in a single array element, only the
// first property will be considered for sorting.
//
// You can also specify a sort by function that will return the value to be used for sorting.
// For example, to sort by the length of the name property:
// ```ts
// let sortedArray = sortArray(myArray, item => item.firstname.length); // sort by the length of the firstname property
//
// // Sort by custom priority value in descending order
// sortedArray = sortArray(myArray, {
//     cb: item =>  item.priority === 'high' ? 3 : item.priority === 'medium' ? 2 : 1,
//     descending: true
// });
//
// // sort by multiple criteria: first by the full name, then by custom priority value in descending order
// sortedArray = sortArray(myArray, [
//     item => `${item.firstname} ${item.lastname}`,
//     {
//         cb: item =>  item.priority === 'high' ? 3 : item.priority === 'medium' ? 2 : 1,
//         descending: true
//     }
// ]);
// ```
//
// #### Handle Nulls
// By default if the field being sorted is null it is pushed to the end of the list. If you want them to be pushed to the beginning
// instead, you can set the `nullDescending` option to `false` in the third `descending` parameter.
//
// ```ts
// all items with a `name` property of null will be moved to the start of the list in all forms of the function
// let sortedArray = sortArray(myArray, 'name', { nullDescending: false });
// sortedArray = sortArray(myArray, { 'name': true }, { nullDescending: false });
// sortedArray = sortArray(myArray, ['name'], { nullDescending: false });
// sortedArray = sortArray(myArray, [{ 'name': true }], { nullDescending: false });
// sortedArray = sortArray(myArray, [{ cb: item => item.name, descending: false }], { nullDescending: false });
// ```
export function sortArray<T>(array: T[], orderBy: keyof T, descending?: boolean | ArraySortOptions): T[];
export function sortArray<T>(array: T[], orderBy: (arr: T) => unknown, descending?: boolean | ArraySortOptions): T[];
export function sortArray<T>(array: T[], orderBy: ArrayOrderByItem<T> | ArrayOrderByItem<T>[], descending?: { nullDescending: boolean, descending?: undefined }): T[];
export function sortArray<T>(array: T[], orderBy: ArrayOrderByItem<T> | ArrayOrderByItem<T>[], descending?: boolean | ArraySortOptions): T[] {
    if (Array.isArray(orderBy) && orderBy.length === 0) return array;
    return sortArr(array, orderBy, descending);
}